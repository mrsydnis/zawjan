import { describe, expect, it } from 'vitest';
import { validReportOtherReason } from '@/domain/validation';
import { createMockServices } from '@/services/mock/adapters';
import type { PersonaId } from '@/services/mock/fixtures';

const mk = (scenarioId: string, persona?: PersonaId) =>
  createMockServices({ scenarioId, latencyMs: 0, ...(persona ? { persona } : {}) });

function makeSizedFile(name: string, type: string, size: number): File {
  const file = size === 0 ? new File([], name, { type }) : new File(['x'], name, { type });
  if (size > 0) Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('BrandyKeun — Unit Testing', () => {
  it('UT-01: validasi format berkas upload dokumen dan swafoto', async () => {
    const { services } = mk('unverified');

    for (const [name, type] of [
      ['ktp.jpg', 'image/jpeg'],
      ['ktp.png', 'image/png'],
      ['ktp.pdf', 'application/pdf'],
    ] as const) {
      const res = await services.identity.upload('document', makeSizedFile(name, type, 1024));
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.uploadId).toBeTruthy();
        expect(Object.keys(res.data).sort()).toEqual(['fileName', 'sizeBytes', 'uploadId']);
      }
    }

    const validSelfie = await services.identity.upload('selfie', makeSizedFile('swafoto.png', 'image/png', 1024));
    expect(validSelfie.ok).toBe(true);

    const invalidSelfie = await services.identity.upload('selfie', makeSizedFile('swafoto.pdf', 'application/pdf', 1024));
    expect(invalidSelfie).toEqual({
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Gunakan foto JPG atau PNG.',
    });

    const invalidDoc = await services.identity.upload('document', makeSizedFile('catatan.txt', 'text/plain', 1024));
    expect(invalidDoc).toEqual({
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Gunakan berkas JPG, PNG, atau PDF.',
    });
  });

  it('UT-02: batas ukuran berkas upload (0 B, 8 MB, 8 MB + 1 B)', async () => {
    const { services } = mk('unverified');
    const maxBytes = 8 * 1024 * 1024;

    const atLimit = await services.identity.upload('document', makeSizedFile('tepat-8mb.png', 'image/png', maxBytes));
    expect(atLimit.ok).toBe(true);

    const overLimit = await services.identity.upload('document', makeSizedFile('lebih-8mb.png', 'image/png', maxBytes + 1));
    expect(overLimit).toEqual({
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Ukuran berkas maksimal 8 MB.',
    });

    // Sesuai BVA batas bawah: berkas kosong 0 byte seharusnya ditolak.
    const emptyFile = await services.identity.upload('document', makeSizedFile('kosong.png', 'image/png', 0));
    expect(emptyFile).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' });
  });

  it('UT-03: batas filter usia pada candidates.browse()', async () => {
    const { services } = mk('verified_browsing');

    expect((await services.candidates.browse({ ageMin: 19, ageMax: 80 })).ok).toBe(true);
    expect((await services.candidates.browse({ ageMin: 25, ageMax: 25 })).ok).toBe(true);

    for (const invalid of [
      { ageMin: 18 },
      { ageMax: 81 },
      { ageMin: 25.5 },
      { ageMin: 35, ageMax: 25 },
    ]) {
      expect(await services.candidates.browse(invalid)).toEqual({ ok: false, code: 'VALIDATION_ERROR' });
    }
  });

  it('UT-04: keamanan otorisasi kepemilikan dan konfirmasi izin foto', async () => {
    const authorized = mk('photo_authorized');
    authorized.backend.world.photoGrants.push({
      id: 'pg-foreign',
      ownerId: 'acc-p-other',
      recipientId: 'cand-rahman',
      recipientDisplayName: 'Rahman F.',
      recipientRole: 'participant',
      status: 'active',
      updatedAt: '2026-11-13T00:00:00.000Z',
    });

    const overview = await authorized.services.photos.getOverview();
    if (!overview.ok) throw new Error(overview.code);
    expect(overview.data.grants.map((g) => g.id)).toEqual(['pg-1']);
    expect(Object.keys(overview.data.grants[0]!)).not.toContain('ownerId');

    const revokeForeign = await authorized.services.photos.revoke('pg-foreign');
    expect(revokeForeign).toMatchObject({ ok: false, code: 'NOT_FOUND' });

    const pendamping = mk('photo_pending_pendamping', 'pendamping');
    expect(await pendamping.services.photos.requestGrant(['cand-rahman'])).toMatchObject({
      ok: false,
      code: 'FORBIDDEN',
    });

    const confirm = await pendamping.services.photos.confirmAsOwnerPendamping('pg-1');
    expect(confirm).toEqual({ ok: true, data: undefined });
    expect(pendamping.backend.world.photoGrants[0]?.status).toBe('active');
  });

  it('UT-05: batas validasi alasan laporan kategori Lainnya', () => {
    expect(validReportOtherReason('a')).toBe(true);
    expect(validReportOtherReason('a'.repeat(100))).toBe(true);

    expect(validReportOtherReason('')).toBe(false);
    expect(validReportOtherReason('   ')).toBe(false);
    expect(validReportOtherReason('a'.repeat(101))).toBe(false);
    expect(validReportOtherReason('a\nb')).toBe(false);
    expect(validReportOtherReason('a\r\nb')).toBe(false);
    expect(validReportOtherReason('a\u2028b')).toBe(false);
  });

  it('UT-06: pemblokiran tidak menimpa riwayat taaruf yang sudah selesai', async () => {
    const { services, backend } = mk('verified_browsing');
    const history = backend.world.taaruf.find((t) => t.id === 'tar-ilham');
    if (!history) throw new Error('Fixture tar-ilham tidak ditemukan');

    const originalReason = history.closedReason;
    const originalClosedAt = history.closedAt;
    expect(originalReason).toBe('declined_by_recipient');

    const blocked = await services.safety.blockUser('cand-ilham');
    expect(blocked).toEqual({ ok: true, data: undefined });
    expect(await services.candidates.getDetail('cand-ilham')).toMatchObject({ ok: false, code: 'NOT_FOUND' });

    // Riwayat lama yang sudah ditutup seharusnya mempertahankan alasan & waktu penutupan aslinya.
    expect(history.closedReason).toBe(originalReason);
    expect(history.closedAt).toBe(originalClosedAt);
  });
});
