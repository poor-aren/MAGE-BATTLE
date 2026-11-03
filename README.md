# MAGE DUEL (v2)

Duel mage 2 pemain di browser. Peluru memantul di tembok, ada power-up, tema map, kustomisasi karakter, dan UI penuh.
Dibuat dari game **MAGE-BATTLE** (clone TankTrouble) dengan asset pixel 16×16 milik sendiri.

## Jalankan
- **Dobel-klik `index.html`** (jalan dari `file://`), atau
- server statis: `python3 -m http.server 8000` lalu buka `http://localhost:8000`, atau deploy ke GitHub Pages / Vercel.
- Internet hanya dipakai untuk font Google (opsional; ada fallback font).

## Kontrol
| | Atas | Bawah | Kiri | Kanan | Tembak |
|---|---|---|---|---|---|
| Mage I | ↑ | ↓ | ← | → | M |
| Mage II | E | D | S | F | Q |

`Esc` / `P` pause · `Enter` lanjut · HP/tablet landscape: stick + tombol FIRE di layar.

## Fitur
- Map **selalu 1 layar** (laptop maupun HP landscape): ukuran dihitung dari rasio layar, tanpa scroll/zoom-out.
- 4 gaya map (Labyrinth, Chambers, Caverns, Colosseum) × 7 tema warna (Crypt, Frostkeep, Emberhall, Mossgrove, Voidspire, Sunscar, Blightmire).
- 8 power-up: Swift Boots, Giant Orb, Triple Cast, Arcane Laser, Phase Shift, Aegis, Rapid Cast, Vital Heart. Muncul 10 detik, buff 20 detik.
- Kustomisasi karakter: warna badan (13 preset + slider hue/saturasi), warna aksen, 7 aksesori, nama.
- Mode 2 pemain atau lawan Bot.
- Menu, setup, settings, how-to, pause, layar akhir ronde/match dengan statistik. Pengaturan tersimpan (localStorage).
- Controller ESP32/MQTT (opsional, mati secara default) lewat Settings.

## Struktur
```
index.html            css/main.css, css/ui.css
js/config.js          SEMUA angka yang bisa di-tuning (kecepatan, power-up, tema, preset warna)
js/mapgen.js          generator map (4 gaya), murni tanpa Phaser
js/art.js             palette swap, aksesori, ikon, bake map ke 1 bitmap
js/game.js            engine: fisika grid, peluru, laser, power-up, bot, alur ronde
js/ui.js              semua UI DOM            js/input.js  keyboard/touch/remote
js/fx.js              partikel, ambient       js/audio.js  SFX WebAudio
js/mqtt.js            controller ESP32 opsional
js/autotile-data.js   GENERATED (tools/derive-autotile.js)
js/assets-inline.js   GENERATED (tools/build-inline-assets.js)
assets/               PNG/MP3 asli kamu (sumber kebenaran)
tests/e2e.js          tes end-to-end headless     tests/art-preview.html  galeri art
tools/                derive/verify autotile, build inline assets, kode legacy v1
docs/NOTES.md         catatan lengkap (root cause, keputusan, cara extend, keterbatasan)
docs/CHANGELOG.md
```

## Dev
```
node tools/build-inline-assets.js     # setelah mengubah file di assets/
node tools/derive-autotile.js 120 > js/autotile-data.js   # setelah mengubah art dinding/lantai
node tools/verify-autotile.js         # cocokkan dengan renderer v1 pada map baru
npm i playwright && node tests/e2e.js http://127.0.0.1:8000/index.html
```
