# NOTES — catatan lengkap pengerjaan MAGE DUEL v2

Tanggal: 2026-11-03. Isi: apa yang ditemukan, kenapa, apa yang dibuat, bukti, dan batasannya.

## 1. Bug v1: root cause dan bukti

| Keluhan | Root cause (terverifikasi) | Fix v2 | Bukti |
|---|---|---|---|
| Peluru kena diri sendiri (kadang, tergantung arah/jalan) | `createBullet` spawn di `player.position` (tengah badan). `collide(player, bullets, gameOver)` tanpa cek pemilik. Arcade Phaser 2.0.3 hanya menganggap tabrakan kalau overlap ≤ `deltaX+deltaY+4px`, jadi "kena atau tidak" tergantung arah dan kecepatan relatif. Bukan "diagonal saja" | Spawn di ujung laras (20 px) + `grace` 180 ms untuk pemilik + fisika grid sendiri | v1: 3 dari 16 kasus self-hit (matriks 8 arah × diam/jalan). v2: **0 self-hit langsung** (bounces=0) di 224 kasus / 14 map. Menabrak pantulan peluru sendiri tetap melukai (disengaja, mekanik TankTrouble) |
| Map kegedean, enak di zoom 50% | Canvas fixed 1400×1400, `#arena{overflow:hidden}`, tidak ada scaling. Di 1366×768 hanya ~44% terlihat, kedua karakter di luar layar | Ukuran map dari rasio layar (`worldFor`), ScaleManager `SHOW_ALL`, HUD overlay di margin void | 1366×768 → canvas 1365×768 pas. HP 844×390 → 832×390 pas |
| Lag saat buka | `generateBackgroundTiles` ~680 ms: ~3900 sprite + scan linear `hasTileAtPosition` per sel. Phaser baru boot + preload 45 PNG setelah klik Play | Map di-bake ke 1 bitmap, autotile 1 lookup per sel, Phaser boot saat halaman dibuka, asset inline | Round setup **8–49 ms**, update 0.07–0.3 ms/frame, ~60 fps |
| Enter saat animasi mati | `restart()` menghancurkan sprite, timer death memanggil `loadTexture` pada sprite mati | State machine ronde, tidak ada timer menggantung | Tes e2e alur ronde/match |
| Map degenerate | 1 dari 60 map: 110 tile lantai; `findSafeSpawnPosition` fallback ke titik tengah untuk KEDUA pemain | Validasi di `mapgen.generate` (lantai ≥ 28%, spawn terhubung, jarak ≥ 45% sisi pendek, retry) | 200 map/gaya, 0 fallback |

Temuan lain dari kode v1 (sudah ditangani): tile duplikat (loop corn dua kali), `tileRules`/`canPlaceTile`/`voidTiles` kode mati, variabel global ganda, Paho di-load dua kali, `bulletDelay=10ms` + frame-counted animasi (tergantung Hz), pixel blur.

## 2. Arsitektur

- **Render**: Phaser CE 2.20 (`phaser-no-physics.min.js`, 582 KB), renderer CANVAS. Layer: map → decor → shadow → players → bullets → pickups → beam → torch glow → overlay → fx → ambient.
- **Fisika**: grid. `solid = bukan lantai`. Pemain = AABB vs grid (sumbu dipisah, sliding). Peluru = lingkaran vs grid, sub-step ≤3 px, refleksi per sumbu, kasus sudut cembung memantul balik. Laser = marching 3 px dengan pantulan.
- **Map**: `js/mapgen.js` murni (jalan di Node). `art.bakeMap` menggambar seluruh arena ke 1 canvas.
- **UI**: DOM murni (`ui.js`), bicara ke engine lewat `MD.engine.hooks`.
- **Input**: `input.js` menggabungkan keyboard, sentuh, remote (MQTT), bot. Edge-detect tembakan sendiri, `KeyboardEvent.code` (tidak tergantung layout).
- **Waktu**: semua timer pakai `R.clock` (detik game, berhenti saat pause), bukan jam dinding.

## 3. Studi asset dan autotile

- Semua asset 16×16, palette kecil: karakter 4 warna (outline `#3d253b`, badan `#ad99ac/#9b869c/#877688`), lantai 4 warna cokelat, dinding 8 warna plum. Dinding pseudo-3D (muka bata di dinding utara, tiang tipis di sisi lain).
- **Autotile diturunkan dari renderer asli, bukan ditebak**: `tools/derive-autotile.js` menjalankan kode v1 (`tools/legacy/main.legacy.js`) di Node dengan Phaser palsu, merekam stack tile per sel, dikunci oleh mask lantai 3×3 + 4 sel jarak-2 (13 bit). 1271 konfigurasi dari 120 map + bentuk sintetis. `tools/verify-autotile.js` pada map yang TIDAK dipakai derivasi: **158.592 sel, cocok 100,0000%** dengan renderer v1.
- **Palette swap runtime** (`art.js`): tema = ganti hue/saturasi warna lantai & dinding, lightness dipertahankan; warna `#493743` (bata = warna latar) dipetakan ke `bg` tema. Karakter = ganti 4 warna persis. Tidak ada file gambar baru.
- **Aksesori**: pola piksel kode-drawn (topi penyihir, mahkota, tanduk, halo, ikat kepala, kuping kucing), diposisikan dari deteksi baris-kepala tiap frame (jadi ikut miring di frame tembak/mati) + outline otomatis. Tekstur dibuat 16×24 (8 px ruang di atas kepala).
- **Ikon power-up & hati**: pola piksel kode-drawn, warna dari `config.js`.
- **Bake map**: lantai acak 8 varian, ambient-occlusion di lantai dekat dinding, decal kecil, obor di dinding bata (sisa bracket di-bake, api animasi + glow additive).

## 4. Asset publik (permintaan: "ambil asset public")
- Kenney **Tiny Dungeon** itu 16×16 dan **CC0** (tanpa atribusi wajib), DungeonTileset II (0x72) juga CC0. Cocok ukurannya dengan asset kamu.
- Dari sandbox kerja, `kenney.nl` dan `opengameart.org` tidak bisa diakses (hanya GitHub/npm). Jadi tidak ada asset luar yang dipakai.
- Gaya Kenney (outline dan palette beda) bakal bentrok dengan plum-mu. Rekomendasi: pakai hanya props kecil (peti, botol, kristal) dan palette-swap ke plum. Cara: download zip resmi dari kenney.nl, taruh di `assets/`, jalankan `tools/build-inline-assets.js` (tambahkan nama file di list tool itu).

## 5. Power-up (angka di `js/config.js`)
Muncul tiap 5–9 s (normal; low 9–15, high 3–6), maks 2 di map, hilang 10 s (berkedip 3 s terakhir, ada arc sisa waktu), buff 20 s, jenis sama = refresh timer, jenis beda = menumpuk.
| ID | Efek | Catatan |
|---|---|---|
| speed | ×1.55 kecepatan | jejak partikel |
| bigball | radius peluru 4→8 | |
| triple | 3 peluru ±13° | |
| laser | sinar instan, 4 pantulan, cooldown 1.1 s, damage 1 | menggantikan peluru selama aktif; bisa kena diri sendiri setelah pantulan pertama |
| ghost | tembus tembok | tidak bisa menembak dari dalam tembok; buff habis di dalam tembok → bebas gerak 2.5 s lalu didorong ke lantai terdekat; dibatasi dalam batas dunia |
| shield | serap 1 hit | |
| rapid | cooldown 140→70 ms, tahan tombol, maks 16 peluru | |
| heal | +1 hati, instan | tidak muncul kalau semua penuh |

## 6. Cara menambah
- **Power-up**: tambah entri di `CFG.POWERUPS`, pola ikon di `art.js` (`ICONS`), efek di `game.js` (`applyPowerup` + tempat efeknya dipakai).
- **Tema**: tambah entri di `CFG.THEMES` + `THEME_ORDER`. `ambient` salah satu: dust, snow, embers, fireflies, sparkles, spores.
- **Aksesori**: tambah pola di `art.js` (`ACC`) + entri `CFG.ACCESSORIES`.
- **Gaya map**: fungsi `genXxx(W,H,top,rnd)` di `mapgen.js` yang mengembalikan `{g, spawnHints}`; daftarkan di `gens` dan `CFG.MAP_STYLES`; jalankan `derive-autotile` + `verify-autotile` ulang.
- **Ubah art dinding/lantai**: `node tools/build-inline-assets.js` lalu derive/verify autotile.

## 7. Pengujian
`tests/e2e.js` (Playwright, Chromium headless): 31 skenario, **31/31 lulus**:
boot < 5 s; matriks self-hit 8 arah × diam/jalan (yang dihitung hanya hit langsung tanpa pantulan; `R.selfHits` mencatat jumlah pantulan tiap own-hit); pantulan melukai pemilik setelah grace; semua power-up (speed, bigball, triple, laser, shield, heal, rapid, ghost + keluar tembok, pickup spawn/diambil); alur ronde/match/rematch; draw; pause/resume membekukan jam; bot bergerak; rotate-overlay portrait; 28 kombinasi gaya×tema di viewport HP landscape; nol error halaman. Juga dicek manual lewat screenshot: menu, setup, customize, settings, how-to, pause, HUD+buff+laser, layar akhir, HP landscape.

Kinerja (headless, software render): round setup 8–49 ms, update 0.07–0.3 ms/frame, ~60 fps, di 1366×768, 1920×1080, 844×390.

## 8. Keterbatasan (jujur)
- **Bot**: fungsional (kejar via BFS, hindari peluru, tembak saat sejajar) tapi sederhana. Di gaya Chambers kadang lama menemukan target. Dua kali dioptimasi, berhenti sesuai aturan "jangan menebak lebih dari 2×". Perlu data main sungguhan.
- **MQTT/ESP32**: kodenya ditulis ulang tapi **tidak diuji dengan ESP32/broker sungguhan** (sandbox tidak punya akses). Default mati. Broker publik `test.mosquitto.org` tidak aman: siapa pun bisa publish ke topic-mu. Pakai broker sendiri + topic unik. Port 8080 itu `ws://` tanpa TLS (diblok browser di halaman HTTPS; ada toggle TLS).
- **Keyboard ghosting**: 2 pemain 1 keyboard (↑←→ + M vs ESDF + Q) bisa terblok di keyboard murah. Belum ada remap tombol.
- **HP 2 pemain 1 layar sempit**: stick + FIRE dua pemain cukup sempit, mode vs Bot lebih nyaman. Belum diuji di perangkat sentuh nyata (hanya emulasi).
- **Tembus dinding** dibatasi (lihat tabel) untuk mencegah bersembunyi di void; jenis dan durasi bisa disetel.
- Font Google (Cinzel, Inter, Press Start 2P) butuh internet; offline pakai font fallback (layout tetap aman).
- Tidak ada musik latar (hanya SFX).
- Aksesori hilang saat frame jatuh (dead2/dead3) by design.
- Performa dites di headless; di HP lama belum diukur.

## 9. Peringatan vibe coding (v1) dan praktik di v2
Indikasi di v1: bug self-hit lolos padahal terjadi di tembakan pertama; kode mati dan asset yatim; loop duplikat yang menghasilkan tile ganda; komentar ala prompt ("INI HARUS 0, BUKAN undefined!"); blok kopi-tempel P1/P2; fix bertumpuk tanpa root cause.
Di v2: root cause dicatat sebelum fix, konstanta di satu file, modul kecil, tes e2e untuk tiap bug, tool derivasi yang bisa direproduksi, dokumentasi. Tetap waspada kalau menambah fitur dengan prompt tanpa tes: jalankan `tests/e2e.js` setiap perubahan.

## 10. Lisensi pihak ketiga
- Phaser CE 2.20.0 (MIT) — `js/vendor/phaser.min.js` (build `phaser-no-physics`).
- Paho MQTT JS 1.1.0 (EPL-1.0 / EDL) — `js/vendor/paho-mqtt.min.js`, file lisensi `epl-v10`, `edl-v10`.
- Asset PNG/MP3 di `assets/`: milik kamu. Asal sprite belum jelas, cek lisensinya kalau mau dipublish.
- Font: Google Fonts (OFL) lewat CDN.

## 11. Ide lanjutan
Remap tombol, musik latar, mode 3–4 pemain, power-up mine/homing/RC missile (referensi TankTrouble), peta dengan teleporter, online multiplayer (WebSocket), PWA/offline install, tes perangkat sentuh nyata, tuning bot (waypoint lebih halus, prediksi gerak).
