import { expect, test } from '@playwright/test';

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('BrandyKeun — System Testing (UI)', () => {
  test('UI-01: alur verifikasi identitas unggah KTP dan swafoto', async ({ page }) => {
    await page.goto('/verifikasi?scenario=unverified');
    await page.getByRole('button', { name: 'Mulai', exact: true }).click();

    const submitButton = page.getByRole('button', { name: 'Kirim untuk diperiksa' });
    await expect(submitButton).toBeDisabled();

    await page.locator('#capture-document').setInputFiles({
      name: 'ktp-fiktif.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    });
    await expect(page.getByText('Terunggah', { exact: true })).toHaveCount(1);
    await expect(submitButton).toBeDisabled();

    await page.locator('#capture-selfie').setInputFiles({
      name: 'swafoto-fiktif.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    });
    await expect(page.getByText('Terunggah', { exact: true })).toHaveCount(2);
    await expect(submitButton).toBeEnabled();

    await submitButton.click();
    await expect(page.getByText(/Memeriksa identitas|Identitas dan usia terverifikasi/)).toBeVisible();
  });

  test('UI-02: pemulihan saat layanan verifikasi KYC tidak tersedia', async ({ page }) => {
    await page.goto('/verifikasi?scenario=kyc_unavailable');
    await expect(page.getByRole('heading', { name: 'Belum dapat diproses' })).toBeVisible();

    await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Unggah dokumen dan swafoto' })).toBeVisible();
  });

  test('UI-03: pembatasan akses Jelajahi untuk akun berusia di bawah 19 tahun', async ({ page }) => {
    await page.goto('/katalog?scenario=underage');
    await expect(page.getByText('Jelajahi belum tersedia')).toBeVisible();
    await expect(page.getByText(/19 tahun ke atas/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Lihat CV' })).toHaveCount(0);
  });

  test('UI-04: validasi filter usia dan preferensi pribadi Jelajahi tidak bocor ke URL', async ({ page }) => {
    await page.goto('/jelajahi?scenario=verified_browsing');
    await expect(page.getByRole('heading', { name: 'Rahman F.' })).toBeVisible();

    await page.getByRole('button', { name: 'Preferensi pribadi' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Usia minimal').fill('35');
    await dialog.getByLabel('Usia maksimal').fill('25');

    await expect(dialog.getByText('Usia minimal tidak boleh melebihi usia maksimal.')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Terapkan' })).toBeDisabled();

    await dialog.getByRole('button', { name: 'Atur ulang' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'Preferensi pribadi' }).click();
    await dialog.getByLabel('Kota / wilayah').fill('Bogor');
    await dialog.getByRole('button', { name: 'Terapkan' }).click();

    await expect(page.getByRole('heading', { name: 'Fikri S.' })).toBeVisible();
    await expect(page.locator('main img')).toHaveCount(0);
    expect(page.url().toLowerCase()).not.toContain('bogor');
  });

  test('UI-05: pemberian izin akses foto dan pencabutan akses pada halaman Privasi', async ({ page }) => {
    await page.goto('/privasi?scenario=active_four_member_chat');

    await page.getByRole('button', { name: 'Bagikan foto' }).click();
    const shareDialog = page.getByRole('dialog');
    await shareDialog.getByRole('checkbox', { name: /Rahman F\./ }).check();
    await shareDialog.getByRole('button', { name: 'Minta konfirmasi pendamping' }).click();

    await expect(page.getByText('Menunggu konfirmasi pendamping', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Cabut akses foto' }).click();
    const revokeDialog = page.getByRole('dialog');
    await revokeDialog.getByRole('button', { name: 'Cabut akses foto' }).click();

    await expect(page.getByText('Dicabut', { exact: true })).toBeVisible();
    await expect(page.getByText('Akses foto dicabut.')).toBeVisible();
  });

  test('UI-06: validasi laporan dan keluar aman tetap tersedia saat pengiriman gagal', async ({ page }) => {
    await page.goto('/laporan/baru?ruang=tar-rahman&subjek=cand-rahman&scenario=report_submission_failed');
    await expect(page.getByRole('heading', { name: 'Buat laporan' })).toBeVisible();

    await page.getByRole('button', { name: 'Tinjau laporan' }).click();
    await expect(page.getByText('Pilih kategori laporan.')).toBeVisible();

    await page.locator('#cat-other').check();
    await page.getByRole('textbox', { name: /Alasan lain/ }).fill('Komunikasi tidak sopan');
    await page.getByRole('button', { name: 'Tinjau laporan' }).click();

    await expect(page.getByRole('heading', { name: 'Periksa yang akan dikirim' })).toBeVisible();
    await page.getByRole('button', { name: 'Kirim laporan' }).click();

    await expect(page.getByText(/Laporan belum terkirim/)).toBeVisible();
    await expect(page.getByText('Perlu keluar sekarang?')).toBeVisible();

    await page.getByRole('button', { name: "Akhiri Ta'aruf" }).click();
    await expect(page.getByText("Ta'aruf telah diakhiri.")).toBeVisible();
  });
});
