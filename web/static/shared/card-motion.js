export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const idOf = node => Number(node.closest("[data-card-id]").dataset.cardId);
const cardsIn = row => [...row.querySelectorAll(".playing-card")];
export const centerOf = node => {
  const { left, top, width, height } = node.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2, width, height };
};

// A fixed layer keeps the lifted cards clear of scrolling hands and transformed seats.
export function paper(src, box, doubleSided = false) {
  const img = new Image();
  img.src = src;
  img.alt = "";
  const node = doubleSided ? document.createElement("div") : img;
  if (doubleSided) node.append(img);
  node.className = doubleSided ? "card-in-flight card-dealing" : "card-in-flight";
  Object.assign(node.style, {
    left: box.x - box.width / 2 + "px", top: box.y - box.height / 2 + "px",
    width: box.width + "px", height: box.height + "px",
  });
  document.body.append(node);
  return node;
}

export function fly(img, frames, duration, delay = 0, reveal, onDone) {
  if (reveal) reveal.style.visibility = "hidden";
  const motion = img.animate(frames, { duration, delay, fill: "both", easing: "cubic-bezier(.2,.64,.32,1)" });
  function done() {
    img.remove();
    if (reveal) reveal.style.visibility = "";
    onDone?.();
  }
  motion.onfinish = done;
  return () => {
    motion.cancel();
    done();
  };
}

export function thrownUp(samples, e, dx, dy, height) {
  samples.push([e.timeStamp, e.clientY]);
  while (samples.length > 1 && e.timeStamp - samples[0][0] > 95) samples.shift();
  const [t, y] = samples[0];
  const speed = (y - e.clientY) / Math.max(16, e.timeStamp - t);
  return -dy > Math.abs(dx) * .48 && (-dy >= height * .64 || (-dy >= 32 && speed > .55));
}

export function bindCardMotion({ hand, table, seats, selection, canSelect, canPlay, tap, play }) {
  hand.classList.add("motion-hand");
  table.classList.add("motion-table");
  let hold = null;
  let dealFlights = [];
  const seatBoxes = () => [...seats.children].map(centerOf);

  function stopDeal() {
    for (const stop of dealFlights) stop();
    dealFlights = [];
  }

  function deal() {
    cancel();
    stopDeal();
    if (reduced()) return;
    const origin = centerOf(table);
    const bots = seatBoxes();
    const cards = cardsIn(hand);
    const boxes = cards.map(centerOf);
    const deck = { ...origin, width: 48, height: 68 };
    boxes.forEach((box, i) => {
      const delay = i * 36;
      bots.forEach((seat, j) => {
        if (!seat.width) return;
        const dx = seat.x - origin.x, dy = seat.y - origin.y;
        const back = paper("/assets/cards/BACK.svg", deck);
        dealFlights.push(fly(back, [
          { transform: "rotate(-12deg)" },
          { transform: `translate(${dx}px,${dy}px) rotate(${dx * .09}deg) scale(.48)`, opacity: 0 },
        ], 185, delay + j * 9));
      });
      const x = origin.x - box.x, y = origin.y - box.y;
      const back = paper("/assets/cards/BACK.svg", box);
      dealFlights.push(fly(back, [
        { transform: `translate(${x}px,${y}px) rotate(-14deg) scale(.55)` },
        { transform: `translate(${x * .35}px,${y * .35}px) rotate(-5deg) scale(.78)`, offset: .65 },
        { transform: `translate(${x * .18}px,${y * .18}px) scale(0,.9)` },
      ], 140, delay + 27));
      const face = paper(cards[i].querySelector("img").src, box);
      dealFlights.push(fly(face, [
        { transform: `translate(${x * .18}px,${y * .18}px) scale(0,.9)` },
        { transform: "translateY(3px)", offset: .88 },
        { transform: "none" },
      ], 110, delay + 167, cards[i]));
    });
  }

  function release(animated) {
    const current = hold;
    hold = null;
    table.classList.remove("throw-ready");
    for (const { card, img } of current.items) {
      if (animated && !reduced() && card.isConnected) {
        fly(img, [{ transform: img.style.transform }, { transform: "none" }], 170, 0, card);
      } else {
        card.style.visibility = "";
        img.remove();
      }
    }
  }
  function cancel() {
    if (hold) release(true);
  }

  hand.addEventListener("pointerdown", e => {
    const card = e.target.closest(".playing-card");
    if (!card || !e.isPrimary || e.button !== 0 || hold || !canSelect()) return;
    stopDeal();
    hand.setPointerCapture(e.pointerId);
    hold = { pointer: e.pointerId, card, id: idOf(card), x: e.clientX, y: e.clientY,
      samples: [[e.timeStamp, e.clientY]], items: [], eligible: canPlay() };
  });

  function move(e) {
    const h = hold;
    if (!h || h.pointer !== e.pointerId) return;
    if (!h.card.isConnected || !canSelect()) return cancel();
    const dx = e.clientX - h.x, dy = e.clientY - h.y;
    if (!h.items.length) {
      if (Math.hypot(dx, dy) < 6) return;
      const group = selection().has(h.id)
        ? cardsIn(hand).filter(card => selection().has(idOf(card))) : [h.card];
      const pivot = group.indexOf(h.card);
      h.items = group.map((card, i) => ({ card, box: centerOf(card), index: i - pivot }));
      const anchor = h.items[pivot].box;
      for (const item of h.items) {
        item.img = paper(item.card.querySelector("img").src, item.box);
        item.card.style.visibility = "hidden";
        item.shift = anchor.x - item.box.x + item.index * anchor.width * .32;
      }
    }
    h.ready = h.eligible && canPlay() && thrownUp(h.samples, e, dx, dy, h.items[0].box.height);
    table.classList.toggle("throw-ready", h.ready);
    for (const { img, shift, index } of h.items) {
      const tilt = reduced() ? 0 : Math.max(-11, Math.min(11, dx * .09)) + index * 2;
      img.style.transform = `translate3d(${dx + shift}px,${dy - 7 + Math.abs(index) * 2}px,0) rotate(${tilt}deg) scale(1.05)`;
    }
  }

  hand.addEventListener("pointermove", move);
  hand.addEventListener("pointerup", e => {
    move(e);
    const h = hold;
    if (!h || h.pointer !== e.pointerId) return;
    if (!h.items.length) tap(h.id);
    else if (h.ready) {
      if (!selection().has(h.id)) {
        selection().clear();
        selection().add(h.id);
      }
      play();
    }
    if (hold) release(true);
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    hand.addEventListener(type, e => { if (hold?.pointer === e.pointerId) cancel(); });
  }
  window.addEventListener("blur", cancel);
  window.addEventListener("resize", () => {
    cancel();
    stopDeal();
  });
  new MutationObserver(() => {
    if (hold && !hold.card.isConnected) cancel();
  }).observe(hand, { childList: true });
  window.addEventListener("keydown", e => { if (e.key === "Escape") cancel(); });

  // Called only after the game's rules accept the play, before its synchronous render.
  function beforePlay(player, cards) {
    stopDeal();
    const sources = new Map();
    if (!player) {
      for (const card of cardsIn(hand)) sources.set(idOf(card), centerOf(card));
      for (const item of hold?.items ?? []) sources.set(idOf(item.card), centerOf(item.img));
    }
    const seat = player ? seatBoxes()[player - 1] : null;
    if (hold) release(false);
    if (reduced()) return;
    queueMicrotask(() => {
      const layer = table.querySelector(".trick-stack-layer.is-top");
      if (!layer) return;
      const angle = layer.style.getPropertyValue("--toss-rot") || "0deg";
      // The mobile arena scales the whole pile. Remove rotation from its bounding box.
      const radians = Math.abs(parseFloat(angle)) * Math.PI / 180;
      const cos = Math.cos(radians), sin = Math.sin(radians);
      const targets = cardsIn(layer);
      const boxes = targets.map(centerOf);
      targets.forEach((card, i) => {
        const start = player ? seat : sources.get(cards[i]?.id);
        if (!start || !start.width) return;
        const box = boxes[i];
        const dx = start.x - box.x, dy = start.y - box.y;
        const scale = box.width / (card.offsetWidth * cos + card.offsetHeight * sin);
        const dest = { ...box, width: card.offsetWidth * scale, height: card.offsetHeight * scale };
        const img = paper(card.querySelector("img").src, dest);
        fly(img, [
          { transform: `translate(${dx}px,${dy}px) scale(${player ? .52 : start.width / dest.width}) rotate(${player ? -16 : 0}deg)` },
          { transform: `translate(${dx * .42}px,${dy * .42 - 22}px) scale(1.12) rotate(${angle})`, offset: .53 },
          { transform: `translateY(2px) rotate(${angle})`, offset: .9 },
          { transform: `rotate(${angle})` },
        ], player ? 300 : 245, i * 12, card);
      });
      if (!player) for (const card of cardsIn(hand)) {
        const start = sources.get(idOf(card));
        if (start) card.animate([{ translate: (start.x - centerOf(card).x) + "px" }, { translate: "0px" }],
          { duration: 200, easing: "ease-out" });
      }
    });
  }
  return { deal, beforePlay };
}
