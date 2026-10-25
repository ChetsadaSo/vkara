from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import redis


QUEUE_KEY = "vkara:vocal-separation:queue"
JOB_PREFIX = "vkara:vocal-separation:job:"
JOB_ID_PATTERN = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
INPUT_FILES = {"input.mp3", "input.wav", "input.flac"}


def env_int(name: str, fallback: int) -> int:
    try:
        value = int(os.environ.get(name, str(fallback)))
        return value if value > 0 else fallback
    except ValueError:
        return fallback


class VocalWorker:
    def __init__(self) -> None:
        self.storage_dir = Path(os.environ.get("VKARA_VOCAL_STORAGE_DIR", "/data/vkara-vocal"))
        self.model = os.environ.get("DEMUCS_MODEL", "htdemucs")
        self.timeout = env_int("VOCAL_JOB_TIMEOUT_SECONDS", 3600)
        self.redis = redis.Redis(
            host=os.environ.get("REDIS_HOST", "api_redis"),
            port=env_int("REDIS_PORT", 6379),
            password=os.environ.get("REDIS_PASSWORD") or None,
            decode_responses=True,
            socket_timeout=10,
            socket_connect_timeout=10,
        )

    def job_key(self, job_id: str) -> str:
        return f"{JOB_PREFIX}{job_id}"

    def read_job(self, job_id: str) -> dict | None:
        raw = self.redis.get(self.job_key(job_id))
        if not raw:
            return None
        try:
            value = json.loads(raw)
            return value if isinstance(value, dict) else None
        except json.JSONDecodeError:
            return None

    def write_job(self, job: dict, status: str, error: str | None = None) -> None:
        next_job = dict(job)
        next_job["status"] = status
        next_job["updatedAt"] = int(time.time() * 1000)
        if error:
            next_job["error"] = error
        else:
            next_job.pop("error", None)
        remaining = max(1, int((int(next_job["expiresAt"]) / 1000) - time.time()))
        self.redis.set(self.job_key(str(next_job["id"])), json.dumps(next_job), ex=remaining)

    def safe_input_path(self, job_id: str, input_path: str) -> Path:
        if not JOB_ID_PATTERN.fullmatch(job_id) or input_path not in INPUT_FILES:
            raise ValueError("invalid input reference")
        job_dir = (self.storage_dir / job_id).resolve()
        input_file = (job_dir / input_path).resolve()
        if job_dir not in input_file.parents:
            raise ValueError("invalid input reference")
        return input_file

    def separate(self, job: dict) -> None:
        job_id = str(job["id"])
        input_path = self.safe_input_path(job_id, str(job["inputPath"]))
        job_dir = input_path.parent
        output_dir = job_dir / ".demucs-output"
        if not input_path.is_file():
            raise FileNotFoundError("input is unavailable")
        if output_dir.exists():
            shutil.rmtree(output_dir)
        output_dir.mkdir(mode=0o700)

        subprocess.run(
            [
                sys.executable,
                "-m",
                "demucs",
                "--two-stems=vocals",
                "-n",
                self.model,
                "-o",
                str(output_dir),
                str(input_path),
            ],
            check=True,
            timeout=self.timeout,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        vocals = next(output_dir.rglob("vocals.wav"), None)
        accompaniment = next(output_dir.rglob("no_vocals.wav"), None)
        if not vocals or not accompaniment:
            raise RuntimeError("worker outputs are incomplete")
        shutil.copyfile(vocals, job_dir / "vocals.wav")
        shutil.copyfile(accompaniment, job_dir / "accompaniment.wav")
        shutil.rmtree(output_dir, ignore_errors=True)

    def handle(self, payload: str) -> None:
        try:
            envelope = json.loads(payload)
            job_id = str(envelope["jobId"])
        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            return
        if not JOB_ID_PATTERN.fullmatch(job_id):
            return
        job = self.read_job(job_id)
        if not job or job.get("status") != "queued":
            return
        try:
            self.write_job(job, "processing")
            self.separate(job)
            latest = self.read_job(job_id)
            if latest and latest.get("status") == "processing":
                self.write_job(latest, "completed")
        except Exception:
            latest = self.read_job(job_id)
            if latest and latest.get("status") == "processing":
                self.write_job(latest, "failed", "separation_failed")

    def run(self) -> None:
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        while True:
            item = self.redis.brpop(QUEUE_KEY, timeout=5)
            if not item:
                continue
            self.handle(item[1])


if __name__ == "__main__":
    VocalWorker().run()
