import { describe, expect, it } from 'vitest';
import { getTemplateThumb, pruneTemplateThumbs, putTemplateThumb } from './thumbStore';

describe('template thumbnail store', () => {
  it('stores blobs by key and prunes keys from older versions', async () => {
    await putTemplateThumb('p2|v9.1|a|default', new Blob(['new']));
    await putTemplateThumb('p1|v8.1|a|default', new Blob(['old']));
    expect(await getTemplateThumb('p2|v9.1|a|default')).not.toBeNull();
    await pruneTemplateThumbs('p2|v9.');
    expect(await getTemplateThumb('p1|v8.1|a|default')).toBeNull();
    expect(await getTemplateThumb('p2|v9.1|a|default')).not.toBeNull();
    expect(await getTemplateThumb('missing')).toBeNull();
  });
});
