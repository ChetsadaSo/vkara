export const CAR_COMPANION_SCHEME = 'kararod://car';

type CarCompanionUriOptions = {
    roomId: string;
    password?: string | null;
    shareUrl?: string | null;
};

export function buildCarCompanionUri({
    roomId,
    password,
    shareUrl,
}: CarCompanionUriOptions): string {
    const params = new URLSearchParams();
    const normalizedRoomId = roomId.trim();
    if (normalizedRoomId) params.set('roomId', normalizedRoomId);

    const normalizedPassword = password?.trim();
    if (normalizedPassword) params.set('password', normalizedPassword);

    const normalizedShareUrl = shareUrl?.trim();
    if (normalizedShareUrl) params.set('shareUrl', normalizedShareUrl);

    return `${CAR_COMPANION_SCHEME}?${params.toString()}`;
}
