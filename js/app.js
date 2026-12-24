/* Standalone Runtime Shim (gitar-akor) — zero-backend, zero-login, localStorage-only via VibeRuntime */
window.__VIBE_STANDALONE__ = true;
window.__VIBE_APP_ID__ = "gitar-akor";
if (typeof window.isLoggedIn !== 'function') window.isLoggedIn = function () { return false; };
if (typeof window.getCurrentUser !== 'function') window.getCurrentUser = function () { return null; };
if (typeof window.syncAppUserData !== 'function') window.syncAppUserData = async function () { return null; };
if (typeof window.saveAppUserData !== 'function') window.saveAppUserData = async function (aid, k, v) {
  return window.VibeRuntime ? window.VibeRuntime.storage.set(aid, k, v) : false;
};

const SCALE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// XSS Prevention: HTML escape utility
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

        let chordLibrary = {};
        let songsList = [];
        let currentSong = null;
        let transposeSteps = 0;
        let isScrolling = false;
        let scrollTimer = null;

function isAkorStandalone() {
  if (typeof window !== 'undefined' && window.__VIBE_STANDALONE__ === true) return true;
  if (typeof window !== 'undefined' && window.VibeRuntime && window.VibeRuntime.isStandalone === true) return true;
  try {
    const h = (window.location && window.location.hostname) || '';
    const p = (window.location && window.location.protocol) || '';
    return p === 'file:' || h.endsWith('.github.io');
  } catch (_) { return false; }
}

const LOCAL_CHORD_DIAGRAMS = {
  'C': { fingers: ['x', '3', '2', '0', '1', '0'], bar: null, title: 'Do Majör (C)' },
  'D': { fingers: ['x', 'x', '0', '2', '3', '2'], bar: null, title: 'Re Majör (D)' },
  'E': { fingers: ['0', '2', '2', '1', '0', '0'], bar: null, title: 'Mi Majör (E)' },
  'F': { fingers: ['1', '3', '3', '2', '1', '1'], bar: 1, title: 'Fa Majör (F)' },
  'G': { fingers: ['3', '2', '0', '0', '0', '3'], bar: null, title: 'Sol Majör (G)' },
  'A': { fingers: ['x', '0', '2', '2', '2', '0'], bar: null, title: 'La Majör (A)' },
  'B': { fingers: ['x', '2', '4', '4', '4', '2'], bar: 2, title: 'Si Majör (B)' },
  'Am': { fingers: ['x', '0', '2', '2', '1', '0'], bar: null, title: 'La Minör (Am)' },
  'Em': { fingers: ['0', '2', '2', '0', '0', '0'], bar: null, title: 'Mi Minör (Em)' },
  'Dm': { fingers: ['x', 'x', '0', '2', '3', '1'], bar: null, title: 'Re Minör (Dm)' },
  'B7': { fingers: ['x', '2', '1', '2', '0', '2'], bar: null, title: 'Si Yedili (B7)' }
};

const LOCAL_POPULAR_SONGS = [
  {
    id: 'sng_akdeniz',
    title: 'Akdeniz Akşamları',
    artist: 'Haluk Levent',
    key: 'Am',
    chords: ['Am', 'Dm', 'E', 'Am'],
    lyrics: '[Am] Akdeniz akşamları bir [Dm] başka oluyor\n[E] Hele bir de aylardan [Am] temmuz ise bir başka\n[Am] Sahilde oturmuş bir [Dm] şarkı söylüyor\n[E] Dalgalar bana eşlik [Am] ediyor'
  },
  {
    id: 'sng_hotel',
    title: 'Hotel California',
    artist: 'Eagles',
    key: 'Bm',
    chords: ['Am', 'E', 'G', 'D', 'F', 'C', 'Dm'],
    lyrics: '[Am] On a dark desert highway, [E] cool wind in my hair\n[G] Warm smell of colitas, [D] rising up through the air\n[F] Up ahead in the distance, [C] I saw a shimmering light\n[Dm] My head grew heavy and my sight grew dim, [E] I had to stop for the night'
  },
  {
    id: 'sng_unutamadim',
    title: 'Unutamadım',
    artist: 'Barış Manço',
    key: 'Em',
    chords: ['Em', 'Am', 'D', 'G', 'C', 'B7'],
    lyrics: '[Em] Dün yine yapayalnız dolaştım [Am] yollarda\n[D] Yağmurlarda ıslanan bomboş [G] sokaklarda\n[C] Gözlerimde yaşlarla yürüdüm [Am] ağlayarak\n[B7] Seni andım bu gece yine [Em] unutamadım'
  }
];

        async function initChordStudio() {
          try {
            let data;
            if (isAkorStandalone()) {
              data = { success: true, diagrams: LOCAL_CHORD_DIAGRAMS, songs: LOCAL_POPULAR_SONGS };
            } else {
              const res = await fetch('/api/chords/library');
              data = await res.json();
            }
            if (!data.success) throw new Error('Akor kütüphanesi yüklenemedi');

            chordLibrary = data.diagrams || {};
            songsList = data.songs || [];

            // Şarkı Seçiciyi Doldur
            const sel = document.getElementById('select-song');
            window.vibeSetHTML(sel, songsList.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title)} - ${escapeHtml(s.artist)}</option>`).join(''));

            // Akor haplarını oluştur
            renderChordPills();

            // İlk şarkıyı yükle
            if (songsList.length > 0) {
              loadSong(songsList[0]);
            }
          } catch(err) {
            (window.showToast ? window.showToast('Akor verileri alınamadı: ' + err.message) : console.warn('Akor verileri alınamadı: ' + err.message));
          }
        }

        function renderChordPills() {
          const container = document.getElementById('chord-pills');
          window.vibeSetHTML(container, Object.keys(chordLibrary).map(c => `
            <button data-vibe-onclick="displayChordDiagram|${window.vibeEncodeToken(c)}" class="px-2 py-0.5 rounded-md text-mistral-ink font-bold bg-mistral-cream hover:bg-mistral-cream-deeper text-mistral-ink border border-mistral-beige-deep font-mono font-bold text-xs transition">
              ${escapeHtml(c)}
            </button>
          `).join(''));
        }

        function displayChordDiagram(chord) {
          const info = chordLibrary[chord] || { fingers: ['x', 'x', 'x', 'x', 'x', 'x'], title: chord };
          document.getElementById('active-chord-name').innerText = info.title || chord;

          const box = document.getElementById('fretboard-display');
          const strings = ['e (1. tel)', 'B (2. tel)', 'G (3. tel)', 'D (4. tel)', 'A (5. tel)', 'E (6. tel)'];
          
          let html = '<div class="space-y-1 font-mono text-[11px]">';
          info.fingers.forEach((f, idx) => {
            const stringName = strings[idx];
            html += `
              <div class="flex items-center justify-between gap-4 py-0.5 border-b border-mistral-hairline/60">
                <span class="text-mistral-stone">${stringName}:</span>
                <strong class="px-2 py-0.5 rounded bg-white border border-mistral-hairline text-mistral-orange font-bold">${escapeHtml(f)}</strong>
              </div>
            `;
          });
          html += '</div>';
          window.vibeSetHTML(box, html);
        }

        function loadSong(song) {
          currentSong = song;
          transposeSteps = 0;
          document.getElementById('lbl-transpose-val').innerText = 'Orijinal (0)';
          document.getElementById('song-title').innerText = song.title;
          document.getElementById('song-artist').innerText = song.artist;
          document.getElementById('song-key').innerText = 'Ton: ' + song.key;
          
          renderSongLyrics(song.lyrics);

          // İlk akoru diyagramda göster
          if (song.chords && song.chords.length > 0) {
            displayChordDiagram(song.chords[0]);
          }
        }

        function onSongSelect() {
          const id = document.getElementById('select-song').value;
          const s = songsList.find(x => x.id === id);
          if (s) loadSong(s);
        }

        function transposeChord(chord, steps) {
          const isMinor = chord.endsWith('m') && !chord.endsWith('dim');
          const is7 = chord.endsWith('7');
          let base = chord.replace('m', '').replace('7', '');

          let idx = SCALE.indexOf(base);
          if (idx === -1) return chord;

          let newIdx = (idx + steps) % 12;
          if (newIdx < 0) newIdx += 12;

          return SCALE[newIdx] + (isMinor ? 'm' : '') + (is7 ? '7' : '');
        }

        function transpose(step) {
          if (!currentSong) return;
          transposeSteps += step;

          const sign = transposeSteps > 0 ? '+' : '';
          document.getElementById('lbl-transpose-val').innerText = transposeSteps === 0 ? 'Orijinal (0)' : `${sign}${transposeSteps} Perde`;

          renderSongLyrics(currentSong.lyrics);
        }

        function renderSongLyrics(rawLyrics) {
          const sheet = document.getElementById('song-sheet');
          
          // [Am] kalıplarını bul ve transpoze et
          const parsed = rawLyrics.replace(/\[([A-G][b#]?[m7]?)\]/g, (match, chord) => {
            const transposed = transposeChord(chord, transposeSteps);
            return `<span data-vibe-onclick="displayChordDiagram|${window.vibeEncodeToken(transposed)}" class="px-1.5 py-0.5 rounded font-bold bg-amber-100 text-amber-900 border border-amber-300 cursor-pointer hover:bg-mistral-orange hover:text-white transition shadow-2xs">${escapeHtml(transposed)}</span>`;
          });

          window.vibeSetHTML(sheet, parsed);
        }

        function toggleAutoScroll() {
          isScrolling = !isScrolling;
          const icon = document.getElementById('scroll-icon');
          const text = document.getElementById('scroll-text');
          const btn = document.getElementById('btn-autoscroll');

          if (isScrolling) {
            icon.innerText = '⏸';
            text.innerText = 'Kaydırmayı Durdur';
            btn.className = 'w-full py-2.5 px-3 rounded-lg bg-mistral-orange text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-xs';
            scrollTimer = setInterval(() => {
              window.scrollBy({ top: 1, behavior: 'auto' });
            }, 45);
          } else {
            icon.innerText = '▶';
            text.innerText = 'Kaydırmayı Başlat';
            btn.className = 'w-full py-2.5 px-3 rounded-lg text-mistral-ink font-bold bg-mistral-cream hover:bg-mistral-cream-deeper text-mistral-ink border border-mistral-beige-deep text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-xs';
            if (scrollTimer) clearInterval(scrollTimer);
          }
        }

        document.addEventListener('DOMContentLoaded', initChordStudio);
window.displayChordDiagram = displayChordDiagram;
