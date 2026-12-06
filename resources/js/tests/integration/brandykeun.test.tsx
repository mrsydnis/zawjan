import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { participantCopy as pc } from '@/content/id/participant';
import { createHttpClient, mapResponse } from '@/services/http/client';
import { createMockServices } from '@/services/mock/adapters';
import { renderScreen } from '../utils';

describe('BrandyKeun — Integration Testing', () => {
  it('IT-01: kontrak data browse minimal dan pemetaan error HTTP client', async () => {
    const { services } = createMockServices({ scenarioId: 'verified_browsing', latencyMs: 0 });
    const browse = await services.candidates.browse({ ageMin: 30, region: 'Bogor' });
    if (!browse.ok) throw new Error(browse.code);

    expect(browse.data.items).toHaveLength(1);
    const first = browse.data.items[0]!;
    expect(Object.keys(first).sort()).toEqual(['age', 'displayName', 'id', 'introduction', 'region']);
    expect(first).toMatchObject({ id: 'cand-fikri', displayName: 'Fikri S.', age: 30, region: 'Bogor' });

    expect(mapResponse(401, { message: 'Unauthenticated.' })).toEqual({ ok: false, code: 'UNAUTHORIZED' });
    expect(mapResponse(419, { message: 'CSRF token mismatch.' })).toEqual({ ok: false, code: 'UNAUTHORIZED' });
    expect(
      mapResponse(422, { message: 'The given data was invalid.', errors: { email: ['Email wajib diisi.'] } }),
    ).toEqual({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { email: 'Email wajib diisi.' },
    });
    expect(mapResponse(503, { message: 'Service Unavailable' })).toEqual({
      ok: false,
      code: 'SERVICE_UNAVAILABLE',
    });

    const htmlFallback = vi.fn().mockResolvedValue(
      new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    expect(await createHttpClient({ fetch: htmlFallback }).get('/api/viewer')).toEqual({
      ok: false,
      code: 'SERVICE_UNAVAILABLE',
    });

    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    expect(await createHttpClient({ fetch: hang, timeoutMs: 5 }).get('/api/viewer')).toEqual({
      ok: false,
      code: 'NETWORK_ERROR',
    });
  });

  it('IT-02: alur opt-in dan opt-out visibilitas profil pada halaman CV Saya', async () => {
    const user = userEvent.setup();
    const v = pc.catalog.visibility;
    const { mock } = renderScreen('/cv-saya', 'verified_browsing');

    expect(await screen.findByText(v.hidden)).toBeVisible();
    const checkbox = screen.getByRole('checkbox', { name: v.consent });
    const showButton = screen.getByRole('button', { name: v.show });

    expect(checkbox).not.toBeChecked();
    expect(showButton).toBeDisabled();

    await user.click(checkbox);
    expect(showButton).toBeEnabled();
    await user.click(showButton);

    expect(await screen.findByText(v.visible)).toBeVisible();
    expect(mock.backend.world.discoveryOptIn).toBe(true);

    await user.click(screen.getByRole('button', { name: v.hide }));
    expect(await screen.findByText(v.hidden)).toBeVisible();
    expect(screen.getByRole('checkbox', { name: v.consent })).not.toBeChecked();
    expect(mock.backend.world.discoveryOptIn).toBe(false);
  });

  it('IT-03: privasi detail kandidat tetap bebas foto pada skenario photo_authorized', async () => {
    const { container, mock } = renderScreen('/calon/cand-rahman', 'photo_authorized');

    expect(await screen.findByText(pc.candidate.photoNote)).toBeVisible();
    expect(container.querySelector('img')).toBeNull();

    const detail = await mock.services.candidates.getDetail('cand-rahman');
    if (!detail.ok) throw new Error(detail.code);
    expect(detail.data).not.toHaveProperty('authorizedPhotoUrl');
    expect(detail.data.capabilities.canViewProtectedPhoto).toBe(false);
  });
});
