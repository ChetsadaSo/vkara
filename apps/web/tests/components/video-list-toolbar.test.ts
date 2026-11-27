import * as React from 'react';
import { describe, expect, it } from 'vitest';

import { VideoListToolbar } from '@/components/pages/youtube/video-list-toolbar';

Object.assign(globalThis, { React });

describe('VideoListToolbar', () => {
    it('aligns trailing actions with the first row when leading actions wrap', () => {
        const toolbar = VideoListToolbar({
            leading: React.createElement('span', null, 'leading actions'),
            trailing: React.createElement('span', null, 'clear queue'),
        });
        const contentRow = toolbar.props.children as React.ReactElement<{ className?: string }>;

        expect(contentRow.props.className).toContain('items-start');
    });
});
