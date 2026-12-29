import { centerOf, fly, paper, reduced, thrownUp } from "./card-motion.js";

const face = card => card.querySelector("img").getAttribute("src");
const back = src => src.endsWith("/BACK.svg");
const visible = node => node && node.getClientRects().length > 0;
const point = (x, y) => ({ x, y });
const selected = ".card-svg-selected";

function dealFace(src, box, delay) {
  const sleeve = paper(src, box, true);
  sleeve.animate([
    { transform: "rotateY(-180deg)" },
    { transform: "rotateY(-180deg)", offset: .32 },
    { transform: "rotateY(0deg)" },
  ], { duration: 265, delay, fill: "backwards", easing: "ease-in-out" });
  return sleeve;
}

// Use only images already rendered for this viewer. Never read a hidden card's identity.
export function mountCardTable({ hand, table, opponents, deck, draggable = hand, multi, offer, playedFrom, edgeScroll }) {
  const zones = [hand, table, opponents].filter(Boolean);
  const cardTypes = ":is(.playing-card, .bot-mini-card-svg, .opp-fan-card)";
  const selector = zones.map(s => `:is(${s}) ${cardTypes}`).join(",");
  const grab = `:is(${draggable}) .playing-card`;
  let previous = [], moving = [], hold, suppressClick = false;
  let oldScroll = point(scrollX, scrollY);
  const flights = new Map();
  function launch(card, img, frames, duration, delay = 0) {
    flights.get(card)?.();
    const stop = fly(img, frames, duration, delay, card, () => flights.delete(card));
    flights.set(card, stop);
  }
  function stopFlights() {
    for (const stop of flights.values()) stop();
  }
  const label = document.createElement("div");
  label.className = "card-drop-label";
  label.hidden = true;
  document.body.append(label);

  function scan() {
    if (hold && !visible(hold.card)) cancel();
    for (const [card, stop] of flights) if (!visible(card)) stop();
    const nodes = [...document.querySelectorAll(selector)].filter(visible);
    const current = nodes.map(card => {
      const zone = zones.find(s => card.closest(s));
      return { card, zone, src: face(card), box: centerOf(card) };
    });
    const originNode = deck && document.querySelector(deck);
    const origin = visible(originNode) ? centerOf(originNode) : point(innerWidth / 2, innerHeight * .42);
    const pool = previous.slice();
    const removed = new Map();
    let incoming = 0;
    for (const item of current) {
      const i = pool.findIndex(p => p.zone === item.zone && p.src === item.src);
      if (i < 0) incoming++;
      else item.from = pool.splice(i, 1)[0];
    }
    for (const p of pool) {
      if (!back(p.src)) removed.set(p.src, p);
    }
    const other = pool.find(p => p.zone === opponents && back(p.src));
    const scroll = point(oldScroll.x - scrollX, oldScroll.y - scrollY);
    oldScroll = point(scrollX, scrollY);
    const orders = new Map();
    const quiet = reduced();
    for (const item of current) {
      const { card, box, zone, src, from } = item;
      card.classList.toggle("card-grabbable", card.matches(grab) && !card.closest(":disabled"));
      if (quiet || !box.width || from?.card === card || card.classList.contains("card-just-flipped")) continue;
      const lifted = moving.find(m => m.src === src && !m.used && (!back(src) || !from));
      if (lifted) lifted.used = true;
      const prior = from ?? removed.get(src);
      const flip = !prior && !back(src) && pool.some(p => p.zone === zone && back(p.src));
      const source = prior || (zone === table && other);
      const seat = !prior && zone === table && playedFrom?.(card);
      const start = lifted?.box ?? (visible(seat) ? centerOf(seat)
        : source ? point(source.box.x + scroll.x, source.box.y + scroll.y) : flip ? box : origin);
      const dx = start.x - box.x, dy = start.y - box.y;
      // Selection changes have their own CSS lift. Only animate a genuine rearrangement.
      if (from && !lifted && (back(src) || (Math.abs(dx) < 5 && Math.abs(dy) < 40))) continue;
      const order = orders.get(zone) || 0;
      if (!from) orders.set(zone, order + 1);
      const delay = from || lifted ? 0 : Math.min(420, order * (incoming > 16 ? 17 : 36));
      const dealing = zone === hand && !prior && !lifted && !flip && !back(src);
      const frames = [
        { translate: `${dx}px ${dy}px`, rotate: from || flip ? "0deg" : "-12deg",
          scale: flip ? "0 1" : source || lifted ? "1" : ".55", opacity: source || lifted || dealing ? 1 : 0 },
        { translate: `${dx * .38}px ${dy * .38 - (flip ? 0 : 12)}px`, scale: "1.04", opacity: 1, offset: .48 },
        { translate: "0px 0px", scale: "1", rotate: "0deg", opacity: 1 },
      ];
      // Cross-row moves pass over scroll containers. Animate only the face visible to the viewer.
      if (!flip && (dealing || Math.abs(dy) > 55) && box.y > 0 && box.y < innerHeight && box.x > 0 && box.x < innerWidth) {
        launch(card, dealing ? dealFace(src, box, delay) : paper(src, box), frames, 265, delay);
      } else {
        card.animate(frames, { duration: from ? 185 : 270, delay, easing: "cubic-bezier(.22,.65,.3,1)", fill: "backwards" });
      }
    }
    previous = current.map(({ card, zone, src, box }) => ({ card, zone, src, box }));
    moving = [];
  }

  // Games replace their rows using innerHTML. Batch all rows of a render into one snapshot.
  const observer = new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes, ...r.removedNodes].some(n =>
      n.nodeType === 1 && (n.matches(cardTypes) || n.querySelector(cardTypes))))) scan();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scan();

  function finish(action) {
    const h = hold;
    hold = null;
    cancelAnimationFrame(h.frame);
    label.hidden = true;
    h.offer?.target?.classList.remove("card-drop-target");
    if (!h.items.length) return;
    suppressClick = true;
    try {
      if (action) {
        moving = h.items.map(({ img, card }) => ({ src: face(card), box: centerOf(img) }));
        action.run();
      }
    } finally {
      queueMicrotask(() => { moving = []; });
      for (const { card, img, box } of h.items) {
        card.classList.remove("card-held");
        if (visible(card) && !reduced()) {
          const dest = centerOf(card);
          const home = `translate(${dest.x - box.x}px, ${dest.y - box.y}px)`;
          launch(card, img, [{ transform: img.style.transform }, { transform: home }], 165);
        } else img.remove();
      }
    }
  }
  function cancel() { if (hold) finish(); }

  document.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0 || hold) return;
    suppressClick = false;
    const card = e.target.closest(".card-grabbable");
    if (!card || card.closest(":disabled")) return;
    hold = { card, id: e.pointerId, x: e.clientX, y: e.clientY, items: [], samples: [[e.timeStamp, e.clientY]] };
    // Capturing on the card preserves the native click on its button or delegated parent.
    card.setPointerCapture(e.pointerId);
  });
  function move(e) {
    const h = hold;
    if (!h || e.pointerId !== h.id) return;
    if (!h.card.isConnected || h.card.closest(":disabled")) return cancel();
    const dx = e.clientX - h.x, dy = e.clientY - h.y;
    if (!h.items.length) {
      if (Math.hypot(dx, dy) < 7) return;
      const cards = multi && h.card.matches(selected)
        ? [...document.querySelectorAll(grab)].filter(c => c.matches(selected) && visible(c)) : [h.card];
      const pivot = cards.indexOf(h.card);
      const anchor = centerOf(h.card);
      h.items = cards.map((card, i) => {
        const box = centerOf(card);
        const img = paper(face(card), box);
        card.classList.add("card-held");
        return { card, img, box, shift: anchor.x - box.x + (i - pivot) * anchor.width * .34,
          lift: anchor.y - box.y, index: i - pivot };
      });
    }
    const up = thrownUp(h.samples, e, dx, dy, h.card.offsetHeight);
    if (edgeScroll) {
      cancelAnimationFrame(h.frame);
      const step = e.clientY < 42 ? -9 : e.clientY > innerHeight - 42 ? 9 : 0;
      if (step) h.frame = requestAnimationFrame(() => {
        const before = scrollY;
        window.scrollBy({ top: step, behavior: "instant" });
        if (hold === h && scrollY !== before) move(e);
      });
    }
    const over = document.elementFromPoint(e.clientX, e.clientY);
    const next = over && offer?.(h.card, over, up);
    if (h.offer?.target !== next?.target) {
      h.offer?.target?.classList.remove("card-drop-target");
      next?.target?.classList.add("card-drop-target");
    }
    h.offer = next;
    label.hidden = !next;
    if (next) {
      if (label.textContent !== next.label) label.textContent = next.label;
      label.style.left = Math.max(86, Math.min(innerWidth - 86, e.clientX)) + "px";
      label.style.top = Math.max(8, e.clientY - h.card.offsetHeight * .7 - 44) + "px";
    }
    const quiet = reduced();
    for (const item of h.items) {
      const tilt = quiet ? 0 : Math.max(-10, Math.min(10, dx * .08)) + item.index * 2;
      item.img.style.transform = `translate3d(${dx + item.shift}px,${dy + item.lift - 7}px,0) rotate(${tilt}deg) scale(1.05)`;
    }
  }
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", e => {
    if (hold?.id !== e.pointerId) return;
    move(e);
    if (!hold) return;
    const tap = !hold.items.length && e.pointerType === "touch" && hold.card;
    finish(hold.offer);
    // A touch immediately following a drag can lose its compatibility click.
    if (tap) {
      suppressClick = true;
      tap.click();
    }
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    document.addEventListener(type, e => { if (hold?.id === e.pointerId) cancel(); });
  }
  for (const type of ["click", "dblclick"]) {
    document.addEventListener(type, e => {
      if (suppressClick && e.isTrusted && e.detail > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }
  function reset() {
    cancel();
    stopFlights();
  }
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", reset);
  window.addEventListener("resize", reset);
  window.addEventListener("scroll", stopFlights);
  document.addEventListener("keydown", e => { if (e.key === "Escape") cancel(); });
  return () => { previous = []; };
}

// Only enabled controls may receive a throw. Their existing handlers own all game rules.
export function throwToButton(label, selector = "button") {
  return (card, over, up) => {
    const button = card.closest(selector);
    if (up && button && !button.disabled) return { label, run: () => button.click() };
  };
}
