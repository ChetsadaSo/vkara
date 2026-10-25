import { describe, expect, it } from 'vitest';

import { buildAgentInviteInstructions } from '@/lib/agent-invite-instructions';

describe('buildAgentInviteInstructions', () => {
    it('returns one Thai line with llms.txt and room id', () => {
        const text = buildAgentInviteInstructions({
            llmsTxtUrl: 'https://vkara.vercel.app/llms.txt',
            roomId: '2690',
            locale: 'th',
        });

        expect(text).toBe(
            'อ่าน https://vkara.vercel.app/llms.txt และเข้าร่วมห้อง 2690 เพื่อช่วยควบคุมห้องให้ฉัน',
        );
    });

    it('returns one English line with llms.txt and room id', () => {
        const text = buildAgentInviteInstructions({
            llmsTxtUrl: 'https://vkara.vercel.app/llms.txt',
            roomId: '2690',
            locale: 'en',
        });

        expect(text).toBe(
            'Read https://vkara.vercel.app/llms.txt and join room 2690 to help me control the room.',
        );
    });

    it('includes password when the host has it', () => {
        expect(
            buildAgentInviteInstructions({
                llmsTxtUrl: 'https://vkara.vercel.app/llms.txt',
                roomId: '2690',
                locale: 'th',
                password: 'party',
            }),
        ).toBe(
            'อ่าน https://vkara.vercel.app/llms.txt และเข้าร่วมห้อง 2690 (รหัสผ่าน: party) เพื่อช่วยควบคุมห้องให้ฉัน',
        );

        expect(
            buildAgentInviteInstructions({
                llmsTxtUrl: 'https://vkara.vercel.app/llms.txt',
                roomId: '2690',
                locale: 'en',
                password: 'party',
            }),
        ).toBe(
            'Read https://vkara.vercel.app/llms.txt and join room 2690 (password: party) to help me control the room.',
        );
    });

    it('includes joinToken when the room has no password', () => {
        expect(
            buildAgentInviteInstructions({
                llmsTxtUrl: 'https://vkara.vercel.app/llms.txt',
                roomId: '2690',
                locale: 'th',
                joinToken: 'tok_abc',
            }),
        ).toBe(
            'อ่าน https://vkara.vercel.app/llms.txt และเข้าร่วมห้อง 2690 (joinToken: tok_abc) เพื่อช่วยควบคุมห้องให้ฉัน',
        );
    });
});
