# Changelog

## 2.0.0 — rewrite (2026-11-03)

### Fixed (bug dari v1, semua punya root cause terverifikasi, lihat NOTES.md)
- **Self-damage**: peluru dibuat di tengah badan penembak + tidak ada cek pemilik. Sekarang peluru spawn di ujung laras + jeda aman 180 ms untuk pemiliknya. Setelah memantul tetap bisa kena pemilik (mekanik asli TankTrouble). Tes: 0/16 self-hit di area terbuka (8 arah × diam/jalan).
- **Map kegedean / harus zoom 50%**: canvas 1400×1400 fixed tanpa scaling. Sekarang ukuran map dihitung dari rasio layar dan di-fit penuh (laptop & HP landscape).
- **Lag awal**: generate tile 680 ms → 8–49 ms (map di-bake ke 1 bitmap, autotile 1 pass, tidak ada ~3900 sprite).
- Enter saat animasi mati → crash `reading 'cache'`. Sekarang alur ronde berbasis state machine.
- Map degenerate (110 tile lantai, kedua pemain spawn di titik yang sama). Generator sekarang memvalidasi: lantai ≥ 28%, spawn terhubung dan berjarak minimum, retry otomatis.
- Dua pemain mati di frame yang sama → skor ganda. Sekarang jadi DRAW.
- Animasi/fire-rate tergantung refresh rate (144 Hz = 2.4× lebih cepat, 1 ketukan = 2 peluru). Sekarang semua berbasis waktu, edge-detect input sendiri.
- MQTT: `SHOOT` menghentikan gerak; state nyangkut saat koneksi putus. Sekarang diperbaiki; Paho tidak lagi di-load dua kali.
- Pixel art blur (antialias on) → crisp (`image-rendering: pixelated`, antialias off).

### Added
- Power-up (8 jenis), mode vs Bot, kontrol sentuh, 4 gaya map, 7 tema, kustomisasi karakter (warna + aksesori + nama), UI menu/setup/settings/how-to/pause/hasil, HUD overlay, FX (partikel, screen shake, obor, ambient per tema), SFX WebAudio, penyimpanan pengaturan.
- Tes e2e headless (31 skenario), tool derivasi + verifikasi autotile, tool inline asset.

### Changed
- Engine: Phaser 2.0.3 + Arcade → Phaser CE 2.20 (build no-physics, hanya render) + fisika grid sendiri.
- `main.js` 1981 baris → modul kecil di `js/`. Semua konstanta di `js/config.js`.
- Asset dibaca dari data inline → jalan dari `file://`.

### Removed
- Arcade physics, ~3900 sprite tile per map, loader PNG satu-satu, Paho via CDN.
- Asset tak terpakai tetap ada di `assets/` (tidak dihapus): ad, blueTank, redTank, body-bg, highlight-bg, hr, midlebrickwall, cornerkananatas, cornerkiriatas.
