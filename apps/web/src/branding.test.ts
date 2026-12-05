import { describe, expect, it } from 'vitest';
import { brandingLogoUrls, MAX_BRANDING_LOGOS } from '@photo-booth/shared';

describe('brandingLogoUrls', () => {
  it('returns an empty list when nothing is configured', () => {
    expect(brandingLogoUrls(undefined)).toEqual([]);
    expect(brandingLogoUrls({})).toEqual([]);
    expect(brandingLogoUrls({ logoUrl: '' })).toEqual([]);
  });

  it('folds a legacy single logoUrl into the list', () => {
    expect(brandingLogoUrls({ logoUrl: 'data:image/png;base64,AAA' })).toEqual(['data:image/png;base64,AAA']);
  });

  it('prefers logoUrls over logoUrl when both exist', () => {
    expect(brandingLogoUrls({ logoUrl: 'data:image/png;base64,OLD', logoUrls: ['data:image/png;base64,NEW'] }))
      .toEqual(['data:image/png;base64,NEW']);
  });

  it('keeps order and drops duplicates', () => {
    expect(brandingLogoUrls({ logoUrls: ['b', 'a', 'b', 'a', 'c'] })).toEqual(['b', 'a', 'c']);
  });

  it(`caps the list at MAX_BRANDING_LOGOS (${MAX_BRANDING_LOGOS})`, () => {
    expect(brandingLogoUrls({ logoUrls: ['1', '2', '3', '4', '5'] })).toEqual(['1', '2', '3']);
  });
});
