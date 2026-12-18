(function () {
      'use strict';

      /* -------------------------------------------------------------- */
      /* Rooftop Rush: a tiny hop game drawn on one readable canvas.     */
      /* -------------------------------------------------------------- */

      const canvas = document.getElementById('game');
      const ctx = canvas.getContext('2d');
      const scoreEl = document.getElementById('score');
      const bestEl = document.getElementById('best');
      const hintEl = document.getElementById('hint');

      const W = 640;
      const H = 400;
      const GROUND = 320;
      const PX = 136;
      const GRAVITY = 1850;
      const JUMP = -640;
      const SPEED = 158;
      const COYOTE = .12;

      ctx.setTransform(2, 0, 0, 2, 0, 0);

      let rng = 20261218;
      function rnd() {
        rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
        return rng / 4294967296;
      }
      function range(a, b) { return a + (b - a) * rnd(); }
      function hash(a, b, c) {
        let n = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1442695041)) >>> 0;
        n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
        return (n ^ (n >>> 16)) >>> 0;
      }

      function makeSkyline(width, minW, maxW, minH, maxH) {
        const items = [];
        let x = 0;
        while (x < width) {
          const w = range(minW, maxW);
          items.push({ x: x, w: w, h: range(minH, maxH), seed: Math.floor(rnd() * 1e9) });
          x += w;
        }
        return { items: items, period: x };
      }

      const far = makeSkyline(900, 34, 72, 58, 148);
      const mid = makeSkyline(900, 44, 86, 86, 184);
      const clouds = Array.from({ length: 5 }, function () {
        return { x: range(0, W), y: range(38, 150), s: range(.65, 1.25), v: range(5, 11), a: range(.16, .28) };
      });
      const stars = Array.from({ length: 38 }, function () {
        return { x: range(0, W), y: range(8, 205), r: range(.7, 1.8), ph: range(0, 6.28), tw: range(1.2, 3.2) };
      });

      let platforms = [];
      let particles = [];
      let nextId = 1;
      let score = 0;
      let best = 0;
      let distance = 0;
      let lastT = 0;
      let firstJump = false;
      let missFlash = 0;
      const player = { y: GROUND, vy: 0, grounded: true, tilt: 0, coyote: COYOTE };

      function updateScores() {
        scoreEl.textContent = String(score);
        bestEl.textContent = String(Math.max(best, score));
      }

      function makePlatform(x) {
        const w = range(160, 250);
        return { id: nextId++, x: x, w: w, seed: Math.floor(rnd() * 1e9), scored: false };
      }

      function resetRun() {
        platforms = [{ id: nextId++, x: -100, w: 470, seed: 77123, scored: true }];
        let edge = platforms[0].x + platforms[0].w;
        while (edge < W + 340) {
          const next = makePlatform(edge + range(56, 84));
          platforms.push(next);
          edge = next.x + next.w;
        }
        player.y = GROUND;
        player.vy = 0;
        player.grounded = true;
        player.coyote = COYOTE;
        player.tilt = 0;
        score = 0;
        particles = [];
        updateScores();
      }

      function spark(x, y, count) {
        for (let i = 0; i < count; i += 1) {
          const angle = range(-Math.PI, 0);
          const speed = range(40, 150);
          particles.push({
            x: x + range(-8, 8),
            y: y + range(-8, 8),
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 30,
            life: range(.3, .65),
            max: .65,
            size: range(1.8, 3.6),
            color: i % 2 ? '#FFD34E' : '#FFF7E6',
          });
        }
      }

      function dust(x, y, count) {
        for (let i = 0; i < count; i += 1) {
          particles.push({
            x: x + range(-10, 8),
            y: y - range(0, 4),
            vx: range(-70, -10),
            vy: range(-50, -10),
            life: range(.25, .45),
            max: .45,
            size: range(2, 4),
            color: '#F4D7C0',
          });
        }
      }

      function jump() {
        if (!player.grounded && player.coyote <= 0) return;
        player.vy = JUMP;
        player.grounded = false;
        player.coyote = 0;
        dust(PX, GROUND, 5);
        if (!firstJump) {
          firstJump = true;
          hintEl.classList.add('hide');
        }
      }

      function update(dt) {
        distance += SPEED * dt;
        for (let i = 0; i < platforms.length; i += 1) platforms[i].x -= SPEED * dt;

        while (platforms.length > 1 && platforms[0].x + platforms[0].w < -140) platforms.shift();

        let last = platforms[platforms.length - 1];
        while (last.x + last.w < W + 340) {
          const next = makePlatform(last.x + last.w + range(56, 84));
          platforms.push(next);
          last = next;
        }

        for (let i = 0; i < platforms.length; i += 1) {
          const p = platforms[i];
          if (!p.scored && p.x + p.w < PX - 10) {
            p.scored = true;
            score += 1;
            best = Math.max(best, score);
            spark(PX, player.y - 30, 12);
            scoreEl.classList.remove('bump');
            void scoreEl.offsetWidth;
            scoreEl.classList.add('bump');
            updateScores();
          }
        }

        if (!player.grounded) {
          player.vy += GRAVITY * dt;
          player.y += player.vy * dt;
        }

        const supported = platforms.some(function (p) { return PX + 9 > p.x && PX - 9 < p.x + p.w; });

        if (supported && player.vy >= 0 && player.y >= GROUND - 2 && player.y <= GROUND + 12) {
          if (!player.grounded) dust(PX, GROUND, 6);
          player.y = GROUND;
          player.vy = 0;
          player.grounded = true;
        }

        if (player.grounded) {
          player.coyote = COYOTE;
          if (!supported) player.grounded = false;
        } else {
          player.coyote = Math.max(0, player.coyote - dt);
        }

        if (player.y > H + 46) {
          resetRun();
          missFlash = .45;
        }

        if (player.grounded) {
          player.tilt *= .78;
        } else {
          player.tilt = Math.max(-.18, Math.min(.2, player.vy / 2200));
        }

        for (let i = particles.length - 1; i >= 0; i -= 1) {
          const p = particles[i];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 520 * dt;
          p.life -= dt;
          if (p.life <= 0) particles.splice(i, 1);
        }

        missFlash = Math.max(0, missFlash - dt * 1.6);
      }

      function drawCloud(c, t) {
        const x = ((c.x + t * c.v) % (W + 180)) - 90;
        ctx.fillStyle = 'rgba(255,234,224,' + c.a + ')';
        ctx.beginPath();
        ctx.ellipse(x, c.y, 38 * c.s, 11 * c.s, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 24 * c.s, c.y - 8 * c.s, 25 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
        ctx.ellipse(x - 27 * c.s, c.y + 2 * c.s, 22 * c.s, 8 * c.s, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      function drawSkyline(sky, factor, baseY, color, windowColor) {
        const offset = -((distance * factor) % sky.period);
        for (let rep = 0; rep < 2; rep += 1) {
          for (let i = 0; i < sky.items.length; i += 1) {
            const b = sky.items[i];
            const x = offset + rep * sky.period + b.x;
            if (x > W || x + b.w < 0) continue;
            const top = baseY - b.h;

            ctx.fillStyle = color;
            ctx.fillRect(x, top, b.w, b.h + 120);

            if (b.seed % 7 === 0) {
              ctx.fillRect(x + b.w * .5, top - 12, 2, 12);
              ctx.fillStyle = windowColor;
              ctx.fillRect(x + b.w * .5 - 2, top - 15, 6, 4);
              ctx.fillStyle = color;
            }

            ctx.fillStyle = windowColor;
            const cols = Math.max(1, Math.floor((b.w - 8) / 12));
            const rows = Math.max(1, Math.floor((b.h - 10) / 14));
            for (let r = 0; r < rows; r += 1) {
              for (let c = 0; c < cols; c += 1) {
                if (hash(b.seed, r, c) % 7 < 2) ctx.fillRect(x + 7 + c * 12, top + 8 + r * 14, 5, 7);
              }
            }
          }
        }
      }

      function drawBackground(t) {
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#151D52');
        sky.addColorStop(.36, '#453B8A');
        sky.addColorStop(.64, '#C65483');
        sky.addColorStop(.84, '#FF9465');
        sky.addColorStop(1, '#FFD27B');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);

        for (let i = 0; i < stars.length; i += 1) {
          const s = stars[i];
          ctx.globalAlpha = (.25 + .65 * Math.abs(Math.sin(t * s.tw + s.ph))) * (1 - s.y / 260);
          ctx.fillStyle = '#FFF4D6';
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        const sx = 486;
        const sy = 118;
        const sr = 64;
        const glow = ctx.createRadialGradient(sx, sy, 20, sx, sy, 150);
        glow.addColorStop(0, 'rgba(255,216,120,.35)');
        glow.addColorStop(1, 'rgba(255,216,120,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(sx - 150, sy - 150, 300, 300);

        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.clip();
        const sun = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
        sun.addColorStop(0, '#FFF1A6');
        sun.addColorStop(.55, '#FFD34E');
        sun.addColorStop(1, '#FF7A6B');
        ctx.fillStyle = sun;
        ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
        ctx.fillStyle = 'rgba(116,58,124,.42)';
        [18, 33, 46, 57].forEach(function (dy, index) {
          ctx.fillRect(sx - sr, sy + dy, sr * 2, 3 + index);
        });
        ctx.restore();

        for (let i = 0; i < clouds.length; i += 1) drawCloud(clouds[i], t);

        drawSkyline(far, .16, 356, 'rgba(66,58,126,.92)', 'rgba(255,211,120,.48)');
        drawSkyline(mid, .32, 372, '#2C2C6B', 'rgba(255,196,111,.62)');

        const haze = ctx.createLinearGradient(0, 250, 0, H);
        haze.addColorStop(0, 'rgba(255,142,104,0)');
        haze.addColorStop(1, 'rgba(255,162,108,.3)');
        ctx.fillStyle = haze;
        ctx.fillRect(0, 250, W, H - 250);

        ctx.fillStyle = '#121735';
        ctx.fillRect(0, H - 30, W, 30);
        ctx.fillStyle = 'rgba(255,196,111,.35)';
        const shift = (distance * .5) % 41;
        for (let i = 0; i < 20; i += 1) {
          const x = i * 41 + 17 - shift;
          ctx.fillRect(x, H - 21 + (i % 3) * 6, 4, 3);
        }
      }

      function drawPlatform(p) {
        const x = p.x;
        const y = GROUND;
        const w = p.w;

        const wall = ctx.createLinearGradient(0, y + 8, 0, H);
        wall.addColorStop(0, '#283374');
        wall.addColorStop(1, '#11173C');
        ctx.fillStyle = wall;
        ctx.fillRect(x, y + 8, w, H - y);

        ctx.fillStyle = '#0D1338';
        ctx.fillRect(x, y, w, 9);
        ctx.fillStyle = '#FFB36B';
        ctx.fillRect(x, y, w, 3);
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        ctx.fillRect(x, y + 9, w, 1.5);

        const cols = Math.max(0, Math.floor((w - 24) / 24));
        const rows = Math.max(0, Math.floor((H - y - 38) / 23));
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            const lit = hash(p.seed, r + 3, c + 7) % 4 !== 0;
            ctx.fillStyle = lit ? 'rgba(255,211,78,.84)' : 'rgba(126,146,228,.15)';
            ctx.fillRect(x + 15 + c * 24, y + 29 + r * 23, 10, 12);
            if (lit && hash(p.seed, r, c + 31) % 3 === 0) {
              ctx.fillStyle = 'rgba(255,255,255,.3)';
              ctx.fillRect(x + 15 + c * 24, y + 29 + r * 23, 10, 3);
            }
          }
        }
      }

      function rr(x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      }

      function circle(x, y, r) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.closePath();
      }

      function drawPlayer(t) {
        if (player.grounded) {
          ctx.fillStyle = 'rgba(6,10,32,.35)';
          ctx.beginPath();
          ctx.ellipse(PX, GROUND + 3, 30, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.save();
        ctx.translate(PX, player.y);
        ctx.rotate(player.tilt);

        if (!player.grounded) {
          ctx.strokeStyle = 'rgba(255,244,220,.55)';
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-48, -34);
          ctx.lineTo(-66, -34);
          ctx.moveTo(-44, -22);
          ctx.lineTo(-58, -22);
          ctx.stroke();
        }

        // Delivery box
        ctx.fillStyle = '#FFD34E';
        rr(-39, -53, 25, 23, 5);
        ctx.fill();
        ctx.strokeStyle = '#172554';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = '#172554';
        ctx.fillRect(-39, -45, 25, 3);

        // Wheels
        ctx.fillStyle = '#0D1435';
        circle(-17, -8, 8.2);
        ctx.fill();
        circle(16, -8, 8.2);
        ctx.fill();
        ctx.fillStyle = '#CBD7FF';
        circle(-17, -8, 3);
        ctx.fill();
        circle(16, -8, 3);
        ctx.fill();

        // Scooter deck
        ctx.fillStyle = '#FF5D47';
        rr(-24, -24, 42, 13, 6);
        ctx.fill();
        ctx.strokeStyle = '#172554';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Stem and handlebar
        ctx.strokeStyle = '#FF5D47';
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(16, -23);
        ctx.lineTo(22, -48);
        ctx.stroke();
        ctx.strokeStyle = '#172554';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(16, -50);
        ctx.lineTo(29, -50);
        ctx.stroke();

        // Scarf
        const wave = Math.sin(t * 12) * 3;
        ctx.strokeStyle = '#FF5D47';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-4, -55);
        ctx.quadraticCurveTo(-15, -62 + wave, -28, -55 - wave);
        ctx.stroke();

        // Rider
        ctx.fillStyle = '#8FE8C2';
        rr(-9, -56, 25, 25, 9);
        ctx.fill();
        ctx.strokeStyle = '#172554';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.strokeStyle = '#8FE8C2';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(11, -46);
        ctx.lineTo(21, -48);
        ctx.stroke();

        ctx.fillStyle = '#FFE2C0';
        circle(4, -66, 10);
        ctx.fill();
        ctx.strokeStyle = '#172554';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.fillStyle = '#172554';
        ctx.beginPath();
        ctx.arc(4, -67, 10.6, Math.PI * 1.03, Math.PI * 2.04);
        ctx.closePath();
        ctx.fill();
        circle(10.5, -65, 1.5);
        ctx.fill();

        ctx.restore();
      }

      function drawParticles() {
        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          ctx.globalAlpha = Math.max(0, p.life / p.max);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      function draw(t) {
        drawBackground(t);
        for (let i = 0; i < platforms.length; i += 1) drawPlatform(platforms[i]);
        drawParticles();
        drawPlayer(t);
        if (missFlash > 0) {
          ctx.fillStyle = 'rgba(255,93,71,' + (missFlash * .45) + ')';
          ctx.fillRect(0, 0, W, H);
        }
      }

      function frame(now) {
        if (!lastT) lastT = now;
        const dt = Math.min(.033, Math.max(0, (now - lastT) / 1000));
        lastT = now;
        update(dt);
        draw(now / 1000);
        window.requestAnimationFrame(frame);
      }

      canvas.addEventListener('pointerdown', function (event) {
        event.preventDefault();
        jump();
      });
      window.addEventListener('keydown', function (event) {
        if ((event.code === 'Space' || event.code === 'ArrowUp') &&
            (event.target === document.body || event.target === document.documentElement)) {
          event.preventDefault();
          jump();
        }
      });

      resetRun();
      window.requestAnimationFrame(frame);

      /* -------------------------------------------------------------- */
      /* Demo report list: reads the same Supabase row.                  */
      /* -------------------------------------------------------------- */

      const listEl = document.getElementById('reports-list');
      const countEl = document.getElementById('count');
      const refreshBtn = document.getElementById('refresh');
      let loadSeq = 0;

      function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
      }

      function typeKey(type) {
        const value = String(type || 'Bug').toLowerCase();
        if (value === 'idea') return 'idea';
        if (value === 'other') return 'other';
        return 'bug';
      }

      function typeLabel(type) {
        const key = typeKey(type);
        if (key === 'idea') return 'Idea';
        if (key === 'other') return 'Other';
        return 'Bug';
      }

      function timeLabel(at) {
        const date = new Date(at);
        if (isNaN(date.getTime())) return 'Time unknown';
        const seconds = (Date.now() - date.getTime()) / 1000;
        if (seconds >= 0 && seconds < 45) return 'Just now';
        if (seconds >= 0 && seconds < 3600) return Math.max(1, Math.round(seconds / 60)) + ' min ago';
        return date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      }

      function safeShot(shot) {
        return typeof shot === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(shot) ? shot : '';
      }

      function emptyBox(title, line, extraClass) {
        const box = el('div', 'empty' + (extraClass ? ' ' + extraClass : ''));
        box.append(el('strong', '', title), document.createTextNode(line));
        return box;
      }

      function reportCard(report) {
        const card = el('article', 'report');
        const meta = el('div', 'meta');
        const key = typeKey(report.type);
        const pill = el('span', 'pill ' + key, typeLabel(report.type));
        const when = el('time', 'when', timeLabel(report.at));
        if (report.at) when.setAttribute('datetime', String(report.at));
        const where = el('span', 'where', String(report.game || 'Unknown page'));
        where.title = String(report.url || report.game || '');
        meta.append(pill, when, where);

        const message = el('p', 'message', String(report.message || '(No message)'));
        card.append(meta, message);

        const shot = safeShot(report.shot);
        if (shot) {
          const image = new Image();
          image.className = 'report-shot';
          image.alt = 'Screenshot from the report';
          image.loading = 'lazy';
          image.src = shot;
          image.addEventListener('error', function () { image.remove(); });
          card.append(image);
        } else {
          card.append(el('div', 'no-shot', 'No picture with this report'));
        }
        return card;
      }

      function renderReports(reports) {
        const shown = reports.slice(0, 50);
        countEl.textContent = shown.length === 1 ? '1 report' : shown.length + ' reports';
        if (!shown.length) {
          listEl.replaceChildren(emptyBox('No reports yet.', 'Tap the bug button, add a note, and send the first one.'));
          return;
        }
        const fragment = document.createDocumentFragment();
        for (let i = 0; i < shown.length; i += 1) fragment.append(reportCard(shown[i]));
        listEl.replaceChildren(fragment);
      }

      async function loadReports() {
        const seq = (loadSeq += 1);
        refreshBtn.disabled = true;
        listEl.setAttribute('aria-busy', 'true');
        if (!listEl.children.length) {
          countEl.textContent = 'Loading…';
          listEl.replaceChildren(emptyBox('Loading reports…', 'Checking the ledger.'));
        }

        try {
          if (!window.BugReporter) throw new Error('bug-reporter.js did not load');
          const reports = await window.BugReporter.list();
          if (seq !== loadSeq) return;
          renderReports(reports);
        } catch (error) {
          if (seq !== loadSeq) return;
          countEl.textContent = 'Offline';
          const reason = String(error && error.message ? error.message : error || 'Unknown error');
          listEl.replaceChildren(emptyBox('Could not load reports', reason, 'error'));
        } finally {
          if (seq === loadSeq) {
            refreshBtn.disabled = false;
            listEl.removeAttribute('aria-busy');
          }
        }
      }

      window.addEventListener('bugreporter:sent', loadReports);
      refreshBtn.addEventListener('click', loadReports);
      loadReports();
    })();
