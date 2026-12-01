import { describe, expect, it } from 'vitest';

import { buildCarCompanionUri } from '@/lib/car-mode-native';

describe('car-mode native companion link', () => {
    it('encodes the active room and share URL for the Android companion', () => {
        expect(
            buildCarCompanionUri({
                roomId: '8243',
                password: 'party & sing',
                shareUrl: 'https://karaoke.surerod.com/th?roomId=8243&password=party',
            }),
        ).toBe(
            'kararod://car?roomId=8243&password=party+%26+sing&shareUrl=https%3A%2F%2Fkaraoke.surerod.com%2Fth%3FroomId%3D8243%26password%3Dparty',
        );
    });

    it('omits optional empty values', () => {
        expect(buildCarCompanionUri({ roomId: '8243', password: ' ', shareUrl: null })).toBe(
            'kararod://car?roomId=8243',
        );
    });
});
