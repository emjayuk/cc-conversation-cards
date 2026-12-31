(function () {
  "use strict";

  var STORAGE_KEY = "talkDeeper.v1";
  var LEVELS = window.TALK_DEEPER_LEVELS || [];
  var QUESTIONS = window.TALK_DEEPER_QUESTIONS || {};

  var app = document.getElementById("app");
  var live = document.getElementById("live");

  var state = loadState();
  var route = parseRoute();
  var timerId = null;
  var timerEndsAt = 0;
  var timerCardKey = "";
  var chimePlayedFor = "";
  var toastTimer = null;
  var dialog = null;
  var drag = null;

  function defaultState() {
    return {
      version: 1,
      onboarded: false,
      nameA: "",
      nameB: "",
      dark: false,
      passPhone: false,
      timerMin: 0,
      favourites: [],
      talkAgain: [],
      explored: {},
      sessions: {},
      custom: [],
      bedtimeDate: "",
      bedtimeId: ""
    };
  }

  function loadState() {
    var base = defaultState();
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      var parsed = JSON.parse(raw);
      return normaliseState(parsed);
    } catch (err) {
      return base;
    }
  }

  function normaliseState(input) {
    var base = defaultState();
    if (!input || typeof input !== "object") return base;
    base.onboarded = !!input.onboarded;
    base.nameA = cleanName(input.nameA);
    base.nameB = cleanName(input.nameB);
    base.dark = !!input.dark;
    base.passPhone = !!input.passPhone;
    base.timerMin = input.timerMin === 2 || input.timerMin === 5 ? input.timerMin : 0;
    base.favourites = uniqueIds(input.favourites);
    base.talkAgain = uniqueIds(input.talkAgain);
    base.explored = input.explored && typeof input.explored === "object" ? input.explored : {};
    base.sessions = input.sessions && typeof input.sessions === "object" ? input.sessions : {};
    base.custom = Array.isArray(input.custom) ? input.custom.filter(validCustom) : [];
    base.bedtimeDate = typeof input.bedtimeDate === "string" ? input.bedtimeDate : "";
    base.bedtimeId = typeof input.bedtimeId === "string" ? input.bedtimeId : "";
    return base;
  }

  function validCustom(item) {
    return item && typeof item.id === "string" && typeof item.level === "string" && typeof item.text === "string" && item.text.trim();
  }

  function uniqueIds(list) {
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    list.forEach(function (id) {
      if (typeof id === "string" && id && !seen[id]) {
        seen[id] = true;
        out.push(id);
      }
    });
    return out;
  }

  function cleanName(value) {
    if (typeof value !== "string") return "";
    return value.replace(/\s+/g, " ").trim().slice(0, 24);
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function parseRoute() {
    var hash = (location.hash || "#home").replace(/^#/, "");
    var parts = hash.split("/");
    return { name: parts[0] || "home", arg: parts[1] || "" };
  }

  function go(name, arg) {
    var next = arg ? "#" + name + "/" + arg : "#" + name;
    if (location.hash !== next) location.hash = next;
    else {
      route = parseRoute();
      render();
    }
  }

  function levelById(id) {
    for (var i = 0; i < LEVELS.length; i++) {
      if (LEVELS[i].id === id) return LEVELS[i];
    }
    return null;
  }

  function builtInCards() {
    var cards = [];
    LEVELS.forEach(function (level) {
      (QUESTIONS[level.id] || []).forEach(function (text, index) {
        cards.push({
          id: level.id + "-" + String(index + 1).padStart(2, "0"),
          level: level.id,
          text: text,
          custom: false
        });
      });
    });
    return cards;
  }

  function customCards() {
    return state.custom.map(function (item) {
      return { id: item.id, level: item.level, text: item.text, custom: true };
    });
  }

  function allCards() {
    return builtInCards().concat(customCards());
  }

  function cardById(id) {
    var cards = allCards();
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].id === id) return cards[i];
    }
    return null;
  }

  function cardsForDeck(deckId) {
    if (deckId === "mix") return allCards();
    if (deckId === "favourites") {
      return state.favourites.map(cardById).filter(Boolean);
    }
    if (deckId === "again") {
      return state.talkAgain.map(cardById).filter(Boolean);
    }
    return allCards().filter(function (card) { return card.level === deckId; });
  }

  function exploredSet(deckId) {
    var list = state.explored[deckId];
    var set = {};
    if (Array.isArray(list)) {
      list.forEach(function (id) { set[id] = true; });
    }
    return set;
  }

  function markExplored(deckId, cardId) {
    if (!state.explored[deckId]) state.explored[deckId] = [];
    if (state.explored[deckId].indexOf(cardId) === -1) {
      state.explored[deckId].push(cardId);
    }
    var card = cardById(cardId);
    if (card && deckId !== card.level) {
      if (!state.explored[card.level]) state.explored[card.level] = [];
      if (state.explored[card.level].indexOf(cardId) === -1) {
        state.explored[card.level].push(cardId);
      }
    }
  }

  function seenAnywhere(cardId) {
    var keys = Object.keys(state.explored);
    for (var i = 0; i < keys.length; i++) {
      var list = state.explored[keys[i]];
      if (Array.isArray(list) && list.indexOf(cardId) !== -1) return true;
    }
    return false;
  }

  function progressFor(levelId) {
    var cards = cardsForDeck(levelId);
    var count = cards.filter(function (card) {
      if (levelId === "mix") return seenAnywhere(card.id);
      return !!exploredSet(levelId)[card.id];
    }).length;
    return { count: count, total: cards.length };
  }

  function shuffle(list) {
    var copy = list.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function ensureSession(deckId, reshuffle) {
    var pool = cardsForDeck(deckId).map(function (card) { return card.id; });
    var session = state.sessions[deckId];
    var valid = session && Array.isArray(session.order) && session.order.length &&
      session.order.every(function (id) { return pool.indexOf(id) !== -1; }) &&
      typeof session.index === "number";

    if (!reshuffle && valid && session.index <= session.order.length) {
      var missing = pool.filter(function (id) { return session.order.indexOf(id) === -1; });
      if (!missing.length) return session;
      if (session.index < session.order.length) {
        session.order = session.order.concat(shuffle(missing));
        saveState();
        return session;
      }
    }

    var seen = exploredSet(deckId);
    if (deckId === "mix") {
      seen = {};
      pool.forEach(function (id) { if (seenAnywhere(id)) seen[id] = true; });
    }
    var unseen = pool.filter(function (id) { return !seen[id]; });
    var order;
    if (!reshuffle && unseen.length) order = shuffle(unseen);
    else order = shuffle(pool);

    session = { order: order, index: 0, history: [], turn: 0 };
    state.sessions[deckId] = session;
    saveState();
    return session;
  }

  function currentCard(deckId) {
    var session = state.sessions[deckId];
    if (!session || !session.order || session.index >= session.order.length) return null;
    return cardById(session.order[session.index]);
  }

  function todayKey() {
    var now = new Date();
    var month = String(now.getMonth() + 1).padStart(2, "0");
    var day = String(now.getDate()).padStart(2, "0");
    return now.getFullYear() + "-" + month + "-" + day;
  }

  function hashString(text) {
    var hash = 2166136261;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function bedtimeCard() {
    var key = todayKey();
    var pool = builtInCards();
    if (state.bedtimeDate === key && state.bedtimeId && cardById(state.bedtimeId)) {
      return cardById(state.bedtimeId);
    }
    var card = pool[hashString(key) % pool.length];
    state.bedtimeDate = key;
    state.bedtimeId = card.id;
    saveState();
    return card;
  }

  function namesReady() {
    return !!(state.nameA && state.nameB);
  }

  function askerName(turn) {
    if (!namesReady()) return turn % 2 === 0 ? "One of you" : "The other";
    return turn % 2 === 0 ? state.nameA : state.nameB;
  }

  function answererName(turn) {
    if (!namesReady()) return turn % 2 === 0 ? "the other" : "the first of you";
    return turn % 2 === 0 ? state.nameB : state.nameA;
  }

  function announce(text) {
    live.textContent = text;
  }

  function toast(text) {
    var existing = document.querySelector(".toast");
    if (existing) existing.remove();
    var node = document.createElement("div");
    node.className = "toast";
    node.setAttribute("role", "status");
    node.textContent = text;
    document.body.appendChild(node);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.remove(); }, 2200);
  }

  function applyTheme() {
    var bedtime = route.name === "bed";
    document.documentElement.classList.toggle("dark", !!state.dark && !bedtime);
    document.documentElement.classList.toggle("bedtime", bedtime);
    var theme = bedtime ? "#141110" : state.dark ? "#1c1615" : "#f5f0ef";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value == null || value === false) return;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else if (key.slice(0, 2) === "on" && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
        else if (key === "dataset") {
          Object.keys(value).forEach(function (dataKey) { node.dataset[dataKey] = value[dataKey]; });
        } else node.setAttribute(key, value === true ? "" : String(value));
      });
    }
    (children || []).forEach(function (child) {
      if (child == null) return;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }

  function iconButton(label, pressed, onClick, glyph) {
    return el("button", {
      class: "icon-btn",
      type: "button",
      "aria-label": label,
      "aria-pressed": pressed ? "true" : "false",
      onClick: onClick
    }, [glyph]);
  }

  function heartGlyph(filled) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("aria-hidden", "true");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M12 20s-7-4.4-9.2-8.2C1 9.2 2.2 6 5.4 6c1.8 0 3.2 1 3.9 2.2C10 7 11.4 6 13.2 6c3.2 0 4.4 3.2 2.6 5.8C13.6 15.6 12 20 12 20z");
    path.setAttribute("fill", filled ? "currentColor" : "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.7");
    svg.appendChild(path);
    return svg;
  }

  function flagGlyph(filled) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("aria-hidden", "true");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M6 4v16M6 5h10l-2 3.2L16 11.5H6");
    path.setAttribute("fill", filled ? "currentColor" : "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.7");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
  }

  function backGlyph() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("aria-hidden", "true");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M15 5l-7 7 7 7");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
  }

  function renderNav(current) {
    return el("nav", { class: "bottom-nav", "aria-label": "Main" }, [
      navBtn("Home", "home", current),
      navBtn("Saved", "saved", current),
      navBtn("Add", "add", current),
      navBtn("Settings", "settings", current)
    ]);
  }

  function navBtn(label, name, current) {
    return el("button", {
      class: "nav-btn",
      type: "button",
      "aria-current": current === name ? "page" : null,
      onClick: function () { go(name); }
    }, [label]);
  }

  function renderWelcome() {
    var nameA = el("input", { id: "nameA", name: "nameA", maxlength: "24", autocomplete: "given-name", value: state.nameA });
    var nameB = el("input", { id: "nameB", name: "nameB", maxlength: "24", autocomplete: "off", value: state.nameB });
    nameA.value = state.nameA;
    nameB.value = state.nameB;

    function finish(skip) {
      if (!skip) {
        state.nameA = cleanName(nameA.value);
        state.nameB = cleanName(nameB.value);
      }
      state.onboarded = true;
      saveState();
      go("home");
    }

    return el("main", { id: "main" }, [
      el("p", { class: "wordmark", text: "Couples Communicate" }),
      el("h1", { text: "Talk Deeper" }),
      el("p", { class: "lede", text: "A quiet deck of conversation cards for the two of you. Add your first names if you like — they appear when you pass the phone." }),
      el("label", { class: "field" }, [el("span", { text: "First name" }), nameA]),
      el("label", { class: "field" }, [el("span", { text: "Their first name" }), nameB]),
      el("div", { class: "stack" }, [
        el("button", { class: "primary", type: "button", text: "Continue", onClick: function () { finish(false); } }),
        el("button", { class: "ghost", type: "button", text: "Skip for now", onClick: function () { finish(true); } })
      ])
    ]);
  }

  function renderHome() {
    var greeting = namesReady()
      ? state.nameA + " & " + state.nameB
      : "For the two of you";

    var decks = LEVELS.map(function (level) {
      var progress = progressFor(level.id);
      return el("button", {
        class: "deck",
        type: "button",
        onClick: function () { startDeck(level.id); }
      }, [
        el("span", { class: "name", text: level.name }),
        el("span", { class: "progress", text: progress.count + "/" + progress.total }),
        el("span", { class: "blurb", text: level.blurb })
      ]);
    });

    var mixProgress = progressFor("mix");

    return el("main", { id: "main" }, [
      el("div", { class: "topbar" }, [
        el("div", {}, [
          el("p", { class: "wordmark", text: "Couples Communicate" }),
          el("h1", { text: "Talk Deeper" })
        ])
      ]),
      el("p", { class: "lede", text: greeting + ". Choose a deck, or keep one card for bedtime." }),
      el("button", {
        class: "bed-cta",
        type: "button",
        onClick: function () { go("bed"); }
      }, [
        el("strong", { text: "One card before bed" }),
        el("span", { text: "The same card all day. Then put the phones down." })
      ]),
      el("p", { class: "section-label", text: "Decks" }),
      el("div", { class: "stack" }, decks.concat([
        el("button", {
          class: "deck mix",
          type: "button",
          onClick: function () { startDeck("mix"); }
        }, [
          el("span", { class: "name", text: "Mix it up" }),
          el("span", { class: "progress", text: mixProgress.count + "/" + mixProgress.total }),
          el("span", { class: "blurb", text: "A shuffle across every level, including your own cards." })
        ])
      ])),
      el("p", { class: "section-label", text: "How you play" }),
      el("div", { class: "toggles" }, [
        el("div", { class: "row" }, [
          el("span", { text: "Pass the phone" }),
          el("button", {
            class: "switch",
            type: "button",
            role: "switch",
            "aria-checked": state.passPhone ? "true" : "false",
            "aria-label": "Pass the phone",
            onClick: function () {
              state.passPhone = !state.passPhone;
              saveState();
              render();
            }
          })
        ]),
        el("div", { class: "row" }, [
          el("span", { text: "Turn timer" }),
          el("div", { class: "chips", role: "group", "aria-label": "Turn timer" }, [
            timerChip(0, "Off"),
            timerChip(2, "2 min"),
            timerChip(5, "5 min")
          ])
        ])
      ]),
      el("a", { class: "footer-link", href: "instructions.html", text: "How to open and play" }),
      renderNav("home")
    ]);
  }

  function timerChip(minutes, label) {
    return el("button", {
      class: "chip",
      type: "button",
      "aria-pressed": state.timerMin === minutes ? "true" : "false",
      text: label,
      onClick: function () {
        state.timerMin = minutes;
        saveState();
        render();
      }
    });
  }

  function startDeck(deckId) {
    var pool = cardsForDeck(deckId);
    if (!pool.length) {
      toast(deckId === "favourites" ? "No favourites yet" : deckId === "again" ? "Nothing saved to talk about again" : "This deck is empty");
      return;
    }
    ensureSession(deckId, false);
    go("play", deckId);
  }

  function deckTitle(deckId) {
    if (deckId === "mix") return "Mix it up";
    if (deckId === "favourites") return "Favourites";
    if (deckId === "again") return "Talk again";
    var level = levelById(deckId);
    return level ? level.name : "Cards";
  }

  function renderPlay(deckId) {
    var pool = cardsForDeck(deckId);
    if (!pool.length) {
      return el("main", { id: "main" }, [
        backHomeBar(deckTitle(deckId)),
        el("p", { class: "empty", text: "There are no cards here yet." }),
        el("button", { class: "primary", type: "button", text: "Back home", onClick: function () { go("home"); } })
      ]);
    }

    var session = ensureSession(deckId, false);
    if (session.index >= session.order.length) {
      return renderExhausted(deckId);
    }

    var card = currentCard(deckId);
    if (!card) return renderExhausted(deckId);
    markExplored(deckId, card.id);
    saveState();

    var fav = state.favourites.indexOf(card.id) !== -1;
    var again = state.talkAgain.indexOf(card.id) !== -1;
    var level = levelById(card.level);

    var children = [
      el("div", { class: "play-head" }, [
        el("button", {
          class: "icon-btn",
          type: "button",
          "aria-label": "Back to home",
          onClick: function () { go("home"); }
        }, [backGlyph()]),
        el("div", { class: "meta" }, [
          el("p", { class: "kicker", text: deckTitle(deckId) }),
          el("p", { text: (session.history.length + 1) + " this round · " + progressLabel(deckId) })
        ])
      ])
    ];

    if (state.passPhone) {
      children.push(el("p", {
        class: "turn",
        text: askerName(session.turn || 0) + " asks · " + answererName(session.turn || 0) + " answers"
      }));
    }

    if (state.timerMin) {
      children.push(el("p", { class: "timer", id: "timer", text: timerLabel() }));
    }

    var cardNode = el("article", { class: "card enter", id: "card" }, [
      el("p", { class: "question", text: card.text }),
      el("p", { class: "level-tag", text: (level ? level.name : "Your card") + (card.custom ? " · yours" : "") })
    ]);
    bindSwipe(cardNode, deckId);

    children.push(el("div", { class: "stage" }, [cardNode]));
    children.push(el("div", { class: "actions" }, [
      el("button", {
        class: "icon-btn",
        type: "button",
        "aria-label": "Previous card",
        disabled: session.history.length ? null : true,
        onClick: function () { previousCard(deckId); }
      }, [backGlyph()]),
      iconButton(fav ? "Remove from favourites" : "Add to favourites", fav, function () { toggleList("favourites", card.id); }, heartGlyph(fav)),
      iconButton(again ? "Remove talk again flag" : "Talk about this again", again, function () { toggleList("talkAgain", card.id); }, flagGlyph(again)),
      el("button", { class: "next", type: "button", text: "Next", onClick: function () { nextCard(deckId, "left"); } })
    ]));
    children.push(el("p", { class: "hint", text: "Swipe the card, or tap Next." }));

    startTimer(deckId + ":" + card.id);
    announce(card.text);
    return el("main", { id: "main" }, children);
  }

  function progressLabel(deckId) {
    var progress = progressFor(deckId === "mix" || deckId === "favourites" || deckId === "again" ? deckId : deckId);
    if (deckId === "favourites" || deckId === "again") {
      var session = state.sessions[deckId];
      var total = session && session.order ? session.order.length : cardsForDeck(deckId).length;
      return Math.min((session ? session.index : 0) + 1, total) + "/" + total;
    }
    return progress.count + "/" + progress.total + " explored";
  }

  function backHomeBar(title) {
    return el("div", { class: "play-head" }, [
      el("button", {
        class: "icon-btn",
        type: "button",
        "aria-label": "Back to home",
        onClick: function () { go("home"); }
      }, [backGlyph()]),
      el("div", { class: "meta" }, [el("p", { class: "kicker", text: title })])
    ]);
  }

  function renderExhausted(deckId) {
    stopTimer();
    return el("main", { id: "main" }, [
      backHomeBar(deckTitle(deckId)),
      el("div", { class: "panel" }, [
        el("h2", { text: "That is the whole deck" }),
        el("p", { class: "lede", text: "You have seen every card in this round. Shuffle again whenever you like — favourites and progress stay as they are." }),
        el("div", { class: "stack" }, [
          el("button", {
            class: "primary",
            type: "button",
            text: "Shuffle again",
            onClick: function () {
              ensureSession(deckId, true);
              render();
            }
          }),
          el("button", { class: "ghost", type: "button", text: "Back home", onClick: function () { go("home"); } })
        ])
      ])
    ]);
  }

  var advancing = false;

  function nextCard(deckId, direction) {
    var session = state.sessions[deckId];
    if (!session || advancing) return;
    var cardNode = document.getElementById("card");
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function advance() {
      advancing = false;
      session.history.push(session.index);
      session.index += 1;
      session.turn = (session.turn || 0) + 1;
      saveState();
      render();
    }
    advancing = true;
    if (cardNode && !reduce) {
      cardNode.classList.remove("enter");
      cardNode.classList.add(direction === "right" ? "leave-right" : "leave-left");
      setTimeout(advance, 220);
    } else advance();
  }

  function previousCard(deckId) {
    var session = state.sessions[deckId];
    if (!session || !session.history.length) return;
    session.index = session.history.pop();
    session.turn = Math.max(0, (session.turn || 0) - 1);
    saveState();
    render();
  }

  function toggleList(key, id) {
    var list = state[key];
    var index = list.indexOf(id);
    if (index === -1) list.push(id);
    else list.splice(index, 1);
    saveState();
    render();
  }

  function bindSwipe(cardNode, deckId) {
    cardNode.addEventListener("pointerdown", function (event) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
      cardNode.setPointerCapture(event.pointerId);
    });
    cardNode.addEventListener("pointerup", function (event) {
      if (!drag || drag.id !== event.pointerId) return;
      var dx = event.clientX - drag.x;
      var dy = event.clientY - drag.y;
      drag = null;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) nextCard(deckId, "left");
        else previousCard(deckId);
      }
    });
    cardNode.addEventListener("pointercancel", function () { drag = null; });
  }

  function timerLabel() {
    if (!state.timerMin) return "";
    if (!timerEndsAt) return state.timerMin + ":00 left on this turn";
    var left = Math.max(0, timerEndsAt - Date.now());
    if (left <= 0) return "Time’s up — finish the thought when you are ready.";
    var total = Math.ceil(left / 1000);
    var mins = Math.floor(total / 60);
    var secs = String(total % 60).padStart(2, "0");
    return mins + ":" + secs + " left on this turn";
  }

  function startTimer(cardKey) {
    if (!state.timerMin || (route.name !== "play" && route.name !== "bed")) {
      stopTimer();
      return;
    }
    if (timerCardKey !== cardKey) {
      timerCardKey = cardKey;
      timerEndsAt = Date.now() + state.timerMin * 60 * 1000;
      chimePlayedFor = "";
    }
    stopTimer(true);
    timerId = setInterval(function () {
      var node = document.getElementById("timer");
      if (!node) return;
      node.textContent = timerLabel();
      if (Date.now() >= timerEndsAt) {
        node.classList.add("done");
        if (chimePlayedFor !== cardKey) {
          chimePlayedFor = cardKey;
          softChime();
        }
      }
    }, 250);
  }

  function stopTimer(keepSchedule) {
    if (timerId) clearInterval(timerId);
    timerId = null;
    if (!keepSchedule) {
      timerCardKey = "";
    }
  }

  function softChime() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var now = ctx.currentTime;
      [523.25, 659.25].forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now + i * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.05, now + i * 0.18 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.7);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.18);
        osc.stop(now + i * 0.18 + 0.75);
      });
    } catch (err) { /* audio is optional */ }
    if (navigator.vibrate) navigator.vibrate([40, 50, 40]);
  }

  function renderBed() {
    var card = bedtimeCard();
    var fav = state.favourites.indexOf(card.id) !== -1;
    var again = state.talkAgain.indexOf(card.id) !== -1;
    var level = levelById(card.level);
    markExplored(card.level, card.id);
    saveState();

    var children = [
      backHomeBar("Before bed"),
      el("h1", { text: "One card before bed" }),
      el("p", { class: "lede", text: "This card stays with you until tomorrow." })
    ];
    if (state.timerMin) children.push(el("p", { class: "timer", id: "timer", text: timerLabel() }));
    children.push(el("article", { class: "card" }, [
      el("p", { class: "question", text: card.text }),
      el("p", { class: "level-tag", text: level ? level.name : "" })
    ]));
    children.push(el("div", { class: "actions" }, [
      el("span"),
      iconButton(fav ? "Remove from favourites" : "Add to favourites", fav, function () { toggleList("favourites", card.id); }, heartGlyph(fav)),
      iconButton(again ? "Remove talk again flag" : "Talk about this again", again, function () { toggleList("talkAgain", card.id); }, flagGlyph(again)),
      el("button", { class: "next", type: "button", text: "Done", onClick: function () { go("home"); } })
    ]));
    children.push(el("p", { class: "nudge", text: "Put the phones down after this." }));
    startTimer("bed:" + card.id);
    announce(card.text);
    return el("main", { id: "main" }, children);
  }

  function renderSaved() {
    return el("main", { id: "main" }, [
      el("p", { class: "wordmark", text: "Couples Communicate" }),
      el("h1", { text: "Saved cards" }),
      el("p", { class: "lede", text: "Hearts are favourites. The flag marks a card you want to talk about again." }),
      el("div", { class: "stack" }, [
        el("button", { class: "primary", type: "button", text: "Play favourites", onClick: function () { startDeck("favourites"); } }),
        el("button", { class: "ghost", type: "button", text: "Play talk-again cards", onClick: function () { startDeck("again"); } })
      ]),
      el("p", { class: "section-label", text: "Favourites" }),
      savedList(state.favourites, "No favourites yet. Tap the heart on a card."),
      el("p", { class: "section-label", text: "Talk again" }),
      savedList(state.talkAgain, "Nothing flagged yet. Use the flag on a card you want to revisit."),
      renderNav("saved")
    ]);
  }

  function savedList(ids, emptyText) {
    if (!ids.length) return el("p", { class: "empty", text: emptyText });
    return el("div", { class: "list" }, ids.map(function (id) {
      var card = cardById(id);
      if (!card) return null;
      var level = levelById(card.level);
      return el("button", {
        class: "list-item",
        type: "button",
        onClick: function () { openSingle(card); }
      }, [
        card.text,
        el("small", { text: (level ? level.name : "Your card") + (card.custom ? " · yours" : "") })
      ]);
    }));
  }

  function openSingle(card) {
    dialog = {
      title: levelById(card.level) ? levelById(card.level).name : "Your card",
      body: card.text,
      actions: [
        { label: "Close", kind: "ghost", onClick: function () { dialog = null; render(); } }
      ]
    };
    render();
  }

  function renderAdd() {
    var select = el("select", { id: "level" });
    LEVELS.forEach(function (level) {
      select.appendChild(el("option", { value: level.id, text: level.name }));
    });
    var area = el("textarea", { id: "customText", maxlength: "280", placeholder: "Write a question in your own words" });

    var mine = state.custom.slice().reverse();

    return el("main", { id: "main" }, [
      el("p", { class: "wordmark", text: "Couples Communicate" }),
      el("h1", { text: "Add a question" }),
      el("p", { class: "lede", text: "Your cards stay on this phone and join the level you choose." }),
      el("label", { class: "field" }, [el("span", { text: "Level" }), select]),
      el("label", { class: "field" }, [el("span", { text: "Question" }), area]),
      el("button", {
        class: "primary",
        type: "button",
        text: "Save question",
        onClick: function () {
          var text = area.value.replace(/\s+/g, " ").trim();
          if (text.length < 8) {
            toast("Write a little more than that");
            return;
          }
          state.custom.push({
            id: "custom-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
            level: select.value,
            text: text.slice(0, 280)
          });
          delete state.sessions[select.value];
          delete state.sessions.mix;
          saveState();
          toast("Saved to " + (levelById(select.value) || {}).name);
          render();
        }
      }),
      el("p", { class: "section-label", text: "Your questions" }),
      mine.length ? el("div", { class: "list" }, mine.map(function (item) {
        var level = levelById(item.level);
        return el("div", { class: "list-item" }, [
          item.text,
          el("small", { text: level ? level.name : item.level }),
          el("button", {
            class: "text-btn",
            type: "button",
            text: "Remove",
            onClick: function () {
              state.custom = state.custom.filter(function (card) { return card.id !== item.id; });
              state.favourites = state.favourites.filter(function (id) { return id !== item.id; });
              state.talkAgain = state.talkAgain.filter(function (id) { return id !== item.id; });
              saveState();
              render();
            }
          })
        ]);
      })) : el("p", { class: "empty", text: "You have not added any questions yet." }),
      renderNav("add")
    ]);
  }

  function renderSettings() {
    var nameA = el("input", { id: "setA", maxlength: "24", value: state.nameA });
    var nameB = el("input", { id: "setB", maxlength: "24", value: state.nameB });
    nameA.value = state.nameA;
    nameB.value = state.nameB;
    var file = el("input", { id: "importFile", type: "file", accept: "application/json,.json", hidden: true });

    return el("main", { id: "main" }, [
      el("p", { class: "wordmark", text: "Couples Communicate" }),
      el("h1", { text: "Settings" }),
      el("label", { class: "field" }, [el("span", { text: "First name" }), nameA]),
      el("label", { class: "field" }, [el("span", { text: "Their first name" }), nameB]),
      el("button", {
        class: "primary",
        type: "button",
        text: "Save names",
        onClick: function () {
          state.nameA = cleanName(nameA.value);
          state.nameB = cleanName(nameB.value);
          saveState();
          toast("Names saved");
        }
      }),
      el("div", { class: "row", style: "margin-top:14px" }, [
        el("span", { text: "Dark mode" }),
        el("button", {
          class: "switch",
          type: "button",
          role: "switch",
          "aria-checked": state.dark ? "true" : "false",
          "aria-label": "Dark mode",
          onClick: function () {
            state.dark = !state.dark;
            saveState();
            render();
          }
        })
      ]),
      el("p", { class: "section-label", text: "Your data" }),
      el("div", { class: "stack" }, [
        el("button", { class: "ghost", type: "button", text: "Export data", onClick: exportData }),
        el("button", {
          class: "ghost",
          type: "button",
          text: "Import data",
          onClick: function () { file.click(); }
        }),
        el("button", {
          class: "danger",
          type: "button",
          text: "Reset progress",
          onClick: function () {
            dialog = {
              title: "Reset progress?",
              body: "This clears which cards you have explored and starts each deck fresh. Names, favourites, talk-again cards, and your own questions stay.",
              actions: [
                { label: "Cancel", kind: "ghost", onClick: function () { dialog = null; render(); } },
                { label: "Reset progress", kind: "danger", onClick: function () {
                  state.explored = {};
                  state.sessions = {};
                  saveState();
                  dialog = null;
                  toast("Progress reset");
                  render();
                } }
              ]
            };
            render();
          }
        })
      ]),
      file,
      el("p", { class: "lede", text: "Everything is stored only on this device. Export a copy if you change phones." }),
      el("a", { class: "footer-link", href: "instructions.html", text: "How to open and play" }),
      renderNav("settings")
    ]);
  }

  function exportData() {
    var payload = {
      app: "talk-deeper",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "talk-deeper-data.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast("Export started");
  }

  function importData(fileObj) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || ""));
        var data = parsed && parsed.app === "talk-deeper" ? parsed.data : parsed;
        state = normaliseState(data);
        state.onboarded = true;
        saveState();
        toast("Data imported");
        go("home");
      } catch (err) {
        toast("That file could not be read");
      }
    };
    reader.readAsText(fileObj);
  }

  function renderDialog() {
    if (!dialog) return null;
    return el("div", { class: "dialog-backdrop", role: "presentation" }, [
      el("div", { class: "dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "dialog-title" }, [
        el("h2", { id: "dialog-title", text: dialog.title }),
        el("p", { text: dialog.body }),
        el("div", { class: "stack" }, dialog.actions.map(function (action) {
          return el("button", {
            class: action.kind || "ghost",
            type: "button",
            text: action.label,
            onClick: action.onClick
          });
        }))
      ])
    ]);
  }

  function render() {
    applyTheme();
    app.replaceChildren();
    var view;
    if (!state.onboarded && route.name !== "bed") view = renderWelcome();
    else if (route.name === "play") view = renderPlay(route.arg || "mix");
    else if (route.name === "bed") view = renderBed();
    else if (route.name === "saved") view = renderSaved();
    else if (route.name === "add") view = renderAdd();
    else if (route.name === "settings") view = renderSettings();
    else view = renderHome();

    app.appendChild(view);
    var modal = renderDialog();
    if (modal) document.body.appendChild(modal);
    else {
      var old = document.querySelector(".dialog-backdrop");
      if (old) old.remove();
    }

    var file = document.getElementById("importFile");
    if (file) {
      file.hidden = true;
      file.addEventListener("change", function () {
        if (file.files && file.files[0]) importData(file.files[0]);
        file.value = "";
      });
    }

    if (route.name !== "play" && route.name !== "bed") stopTimer();
  }

  window.addEventListener("hashchange", function () {
    route = parseRoute();
    dialog = null;
    render();
  });

  document.addEventListener("keydown", function (event) {
    if (route.name !== "play") return;
    if (event.key === "ArrowRight") nextCard(route.arg, "left");
    if (event.key === "ArrowLeft") previousCard(route.arg);
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () { /* offline install is best-effort */ });
    });
  }

  if (!location.hash) location.hash = "#home";
  else {
    route = parseRoute();
    render();
  }
})();
