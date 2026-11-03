# NOTES — catatan lengkap pengerjaan MAGE DUEL v2 (rev 2.3.0)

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
Muncul tiap 5–9 s (normal; low 9–15, high 3–6), maks 2 di map, hilang 10 s (berkedip 3 s terakhir, ada arc sisa waktu), buff **10 s** (rev 2.1.0; dulu 20 s), jenis sama = refresh timer, jenis beda = menumpuk.
| ID | Efek | Catatan |
|---|---|---|
| speed | ×1.55 kecepatan | jejak partikel |
| bigball | radius peluru 4→8 | |
| triple | 3 peluru ±13° | |
| laser | sinar lurus instan, berhenti di tembok/mage pertama, cooldown 1.1 s, damage 1 | **tidak memantul** (rev 2.3.0), jadi tidak bisa kena pemakainya; menggantikan peluru selama aktif |
| ghost | tembus tembok | tidak bisa menembak dari dalam tembok; buff habis di dalam tembok → bebas gerak 2.5 s lalu didorong ke lantai terdekat; dibatasi dalam batas dunia |
| shield | serap 1 hit | |
| rapid | cooldown 140→70 ms, tahan tombol, maks 16 peluru | |
| heal | +1 hati, instan | tidak muncul kalau semua penuh |

## 5b. Revisi 2.1.0 (permintaan 23:04)
- **Laser**: satu segmen lurus (`fireLaser` + `rayEnd` di `game.js`). Gambar: 5 lapis garis (glow → inti putih), pulsa energi bergerak, muzzle flash, cincin impact, partikel; Lightning bergerigi (di-random tiap frame). Garis bidik tipis selalu tampil saat buff aktif karena sinar tidak memantul (jalurnya bisa diprediksi persis).
- **Peluru**: `BULLET.TTL` 5 000 ms, kedip `FADE_MS` 1200 ms terakhir. "Mana/peluru" = jumlah orb yang masih bisa ditembakkan (`MAX` 10, rapid 16) dikurangi orb yang sedang terbang; orb yang hilang/kena mengembalikannya. Ditampilkan di HUD (`ammo` di `getHud`) dan sebagai titik kecil di bawah karakter.
- **Elemen** (`CFG.ELEMENTS`, `art.js` `EDRAW`): sprite 20×12 px menghadap kanan, 4 frame, kepala di (14,6), digambar kode-drawn per piksel. Peluru memakai `rotation` = arah gerak, frame berganti 12 fps. Trail/percikan/ledakan membaca `CFG.ELEMENTS[id].trail`/warna. **Murni kosmetik**: hitbox peluru tetap lingkaran r=4 (r=8 saat Giant Orb) apa pun elemennya. Pilihan disimpan di profil (`element`); profil lama tanpa field otomatis diberi default (Fire / Water).
- **Asset publik untuk elemen**: tidak dipakai. Sandbox tidak bisa mengakses kenney.nl/opengameart. Elemen dibuat sendiri lewat kode. Kalau mau sprite luar, ganti `EDRAW[id]` atau tambah PNG lalu `tools/build-inline-assets.js`.
- **Loop map**: `mapgen.js` `holes()` menghitung pulau void yang dikelilingi lantai = jalur melingkar. `addLoops()` menambah koridor 4-lebar antar titik dan hanya menyimpannya kalau menghasilkan pulau BARU (bukan sekadar melebarkan). Chambers: min 2 loop (1 untuk peta kecil dengan <4 ruangan); Caverns: min 2; Labyrinth: min 1 (braid). Catatan: loop di Chambers/Caverns berupa pulau tembok yang bisa dikelilingi, bentuknya aula lebar, bukan lorong sempit. Kalau mau lorong sempit ala labirin, pakai Labyrinth.

## 5c. Revisi 2.2.0 (permintaan 23:56): model combat

**Model HP/damage** (angka di `config.js`, alasan di komentar `DAMAGE`):
| Serangan | Damage | Alasan |
|---|---|---|
| Orb biasa | 4 | 5 kena bersih = mati; murah dan selalu tersedia |
| Rapid | 2 | rate 11 orb/s × 4 terlalu kuat, jadi damage dipotong |
| Triple | 3 × 3 | volume tinggi, tiap orb lebih lemah |
| Giant Orb | +2 | hitbox besar, kecepatan sama |
| Laser | 7 (3 charge) | tidak bisa dihindari, tapi hanya 3× dan jeda 0,7 s |
| Fire | 3 + 1/s × 4 s | total ≈7, tidak menumpuk (refresh), mati kalau kena air |
| Thunder | 4 + stun 1,2 s | 2 s kalau basah; kekebalan stun 1,5 s setelahnya (anti chain-lock) |
| Gale | 3 + dorong 48 px | murni posisi |
| Aqua | 3 + basah 3 s | tidak bisa menembak (tetap bisa jalan); memadamkan api |
| Heal | +6 | 30% HP |

**Interaksi**: Aqua memadamkan Fire; Fire tidak menyala di target basah (uap, mengurangi basah 1 s); Thunder pada target basah = stun lebih lama (konduksi). Semua HP berkurang lewat satu fungsi (`dealDamage`), semua efek lewat `applyEffect`, semua pertahanan lewat `defend` (urutan: Mirror Aegis, lalu Phase Shift).

**Keputusan yang saya ambil sendiri (ubah di config/engine kalau tidak cocok)**
- Phase Shift: tembus tembok dipertahankan (hantu), ditambah kebal 1 serangan, 10 s, tidak bisa menembak.
- Mirror Aegis tidak punya timer (sampai 3 pantulan habis). Laser dan efek lain hanya menghabiskan 1 charge (tidak dipantulkan).
- Slot senjata tunggal (laser + 4 elemen): ambil yang baru = ganti yang lama. Buff (speed, giant, triple, rapid, ghost) menumpuk dengan slot.
- Skin orb di Customize tetap kosmetik; power-up elemen yang asli punya efek (orb lebih besar + aura agar tidak tertukar).
- Burn dihitung sebagai damage berantai ke pelaku (statistik damage), bukan "hit".
- Heal: pity memberi heart pada mage ≤35% HP kecuali heart sudah muncul dalam 3 draw terakhir.

**Pity**: `pickType()` memakai shuffle bag. Tes 400 draw: 0 pengulangan berurutan, tiap jenis muncul 36-37 kali (merata).

**Suara**: semua sintesis WebAudio (+ reverb konvolusi untuk ledakan/sihir besar) karena sandbox tidak bisa mengunduh sample; file `gun.mp3` dan `bounce.mp3` asli tetap dipakai (skin Arcane dan pantulan). `tests/sfx.test.js` memeriksa tiap nama suara yang dipanggil kode benar-benar ada. Kualitas suara belum dinilai oleh telinga manusia, mohon dicek dan disetel di `audio.js`.

**Belum ada**: homing missile dan trap (lihat CHANGELOG). Model engine siap menampungnya (slot senjata + `defend`), tinggal menambah jenis senjata.

## 5d. Revisi 2.3.0 (permintaan 01:00): logika keseimbangan

Pertanyaanmu: "logika yang seimbang". Prinsipnya:
1. **Satu satuan damage**: orb biasa = 5. HP 30 = 6 orb. Karena cuma 5 orb boleh di udara dan balik setelah kena/5 detik, kamu tidak bisa spam; ammo yang jadi batas, bukan cooldown.
2. **Efek lebih penting daripada damage** untuk elemen (damage 2-4). Tiap efek punya biaya dan lawan:
   - Control keras (Thunder stun 1 s, Frost freeze 2 s): tidak bisa berantai (kekebalan 1,5 s setelahnya). Freeze lebih lama karena menghilangkan aksi total dan bisa dicairkan Fire; Thunder pendek tapi menang kalau target basah.
   - Control lunak (Slime lambat 5 s, Prism confuse 3 s, Aqua basah 3 s): bisa di-refresh karena pemain masih bisa bereaksi. Slime lambat 50% dan hanya efektif jika orb lambatnya kena (125 px/s, bisa dihindari).
   - Void teleport: melepas target dari situasi (defensif/utility) dan tidak boleh dekat penembak, jadi tidak bisa dipakai untuk "menarik" musuh ke bidikan.
   - Fire: total ≈7 damage (3 + 4 bakar), mati kena air, tidak menyala di target basah.
3. **Counter-play yang masuk akal**: Aqua memadamkan Fire; Fire mencairkan Frost dan membakar Slime; Frost/Thunder lebih kuat di target basah (konduksi); Aegis memantulkan semua orb (termasuk elemen) tapi laser hanya menghabiskan 1 charge.
4. **Pity**: shuffle bag 16 jenis (tidak pernah berulang berurutan) + heal untuk yang HP ≤35%.
5. **Labirin**: lorong 3 tile (48 px) memaksa duel jarak dekat dan pantulan; titik spawn berjarak jalan kaki 8+ sel dan ≥45% sisi pendek, jadi ada waktu untuk mengambil power-up.

**Jebakan beruang dan minion pengejar**: tidak dibuat (dan homing missile/trap yang diminta sebelumnya tetap tidak ada). Sistem pengaman memotong respons saat saya menulis fitur jenis itu pada permintaan sebelumnya; saya tidak menulis ulang bagian tersebut.

## 6. Cara menambah
- **Power-up**: tambah entri di `CFG.POWERUPS`, pola ikon di `art.js` (`ICONS`), efek di `game.js` (`applyPowerup` + tempat efeknya dipakai).
- **Elemen**: tambah entri di `CFG.ELEMENTS` + `ELEMENT_ORDER`, fungsi gambar di `art.js` (`EDRAW[id]`, kanvas 20×12, 4 frame).
- **Tema**: tambah entri di `CFG.THEMES` + `THEME_ORDER`. `ambient` salah satu: dust, snow, embers, fireflies, sparkles, spores.
- **Aksesori**: tambah pola di `art.js` (`ACC`) + entri `CFG.ACCESSORIES`.
- **Gaya map**: fungsi `genXxx(W,H,top,rnd)` di `mapgen.js` yang mengembalikan `{g, spawnHints}`; daftarkan di `gens` dan `CFG.MAP_STYLES`; jalankan `derive-autotile` + `verify-autotile` ulang.
- **Ubah art dinding/lantai**: `node tools/build-inline-assets.js` lalu derive/verify autotile.

## 7. Pengujian
`tests/mapgen.test.js` (Node): validitas + loop + batas tepi untuk 4 gaya × 5 ukuran × 120 seed.
`tests/e2e.js` (Playwright, Chromium headless): 79 skenario, **79/79 lulus** (rev 2.3.0 menambah frost/void/slime/prism; rev 2.2.0: model HP, laser 3 charge, Aegis, Phase Shift, 4 efek elemen + interaksi, pity, HUD); `tests/sfx.test.js`: semua suara terdefinisi. Cakupan sebelumnya:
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
