FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update \
    && apt-get install --no-install-recommends -y ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY worker.py ./worker.py

RUN useradd --create-home --uid 10001 worker \
    && mkdir -p /data/vkara-vocal \
    && chown -R worker:worker /app /data/vkara-vocal
USER worker

CMD ["python", "worker.py"]
