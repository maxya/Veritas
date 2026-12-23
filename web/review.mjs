import { emptyReview, fingerprint, parseReview } from "./statements.mjs";

export function setupReview({current, restore}) {
  const $ = id => document.getElementById(id);
  let book = emptyReview(), linked, editing, revision = 0;
  const files = new Map(), selected = new Set();
  const clip = id => book.clips.find(c => c.id === id);
  const statement = id => book.statements.find(s => s.id === id);
  const say = message => $("reviewStatus").textContent = message;
  const newId = () => crypto.randomUUID();
  function node(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }
  function button(text, fn) {
    const b = node("button", text);
    b.onclick = fn;
    return b;
  }
  function stop() {
    const player = $("evidence").querySelector("video");
    if (player) {
      player.pause();
      URL.revokeObjectURL(player.src);
      player.removeAttribute("src");
      player.load();
    }
    $("evidence").replaceChildren();
  }
  function play(s) {
    stop();
    const file = files.get(s.clipId);
    if (!file) {
      const picker = document.createElement("input");
      picker.type = "file";
      picker.accept = "video/*";
      const token = ++revision;
      picker.onchange = async () => {
        const original = picker.files[0];
        if (!original) return;
        try {
          const id = await fingerprint(original);
          if (token !== revision || statement(s.id) !== s) return;
          if (id !== s.clipId) return say("Different clip. Choose the original file for " + clip(s.clipId).label + ".");
          files.set(id, original);
          say(clip(id).label + " linked for playback.");
          draw();
          play(s);
        } catch {
          if (token === revision) say("Could not verify the original file.");
        }
      };
      picker.click();
      return;
    }
    current().video.pause();
    const player = document.createElement("video");
    player.setAttribute("aria-label", "Statement replay · " + description(s));
    player.controls = player.playsInline = true;
    player.src = URL.createObjectURL(file);
    player.onloadedmetadata = () => {
      if (!player.isConnected) return;
      if (Math.round(player.duration * 1000) !== clip(s.clipId).durationMs) {
        stop();
        say("Source duration differs from the review. Check the original clip.");
        return;
      }
      player.currentTime = s.startMs / 1000;
      player.play().catch(() => {});
    };
    player.onplay = () => {
      if (player.currentTime * 1000 >= s.endMs || player.currentTime * 1000 < s.startMs)
        player.currentTime = s.startMs / 1000;
      function tick() {
        if (player.paused || !player.isConnected) return;
        if (player.currentTime * 1000 >= s.endMs) player.pause();
        else requestAnimationFrame(tick);
      }
      tick();
    };
    $("evidence").append(node("p", description(s)), player, button("Close replay", stop));
    $("evidence").scrollIntoView({block:"nearest"});
  }
  function description(s) {
    return clip(s.clipId).label + " · " + (s.startMs / 1000).toFixed(3) + "–" +
      (s.endMs / 1000).toFixed(3) + " s · " + s.source + " · " + s.status;
  }
  function editor(s) {
    editing = s?.id;
    const c = clip(s?.clipId ?? linked);
    $("statementForm").hidden = !c;
    $("statementForm").reset();
    if (!c) return;
    $("clipLabel").value = c.label;
    $("fromMs").value = s?.startMs ?? 0;
    $("toMs").value = s?.endMs ?? c.durationMs;
    $("fromMs").max = c.durationMs - 1;
    $("toMs").max = c.durationMs;
    $("quote").value = s?.quote ?? "";
    $("sourceType").value = s?.source ?? "Quoted";
    $("reviewState").value = s?.status ?? "Unreviewed";
    $("addStatement").textContent = s ? "Update statement" : "Add statement";
    updateControls();
  }
  function updateControls() {
    const {file, busy, visual} = current();
    $("attach").disabled = !file || busy;
    const unavailable = busy || !linked || (editing && statement(editing)?.clipId !== linked);
    $("inPoint").disabled = $("outPoint").disabled = Boolean(unavailable);
    $("useVisual").disabled = Boolean(unavailable || !visual);
  }
  function resetPair() {
    selected.clear();
    $("pairNote").value = "";
  }
  function card(s, controls) {
    const el = node("article", "");
    el.append(node("p", description(s)), node("div", s.quote));
    const actions = node("div", "");
    actions.className = "actions";
    actions.append(button(files.has(s.clipId) ? "Replay" : "Relink source", () => play(s)));
    if (controls) {
      const pick = button(selected.has(s.id) ? "Deselect" : "Compare", () => {
        if (!selected.delete(s.id)) selected.add(s.id);
        const prior = book.pairs.find(p => selected.has(p.left) && selected.has(p.right));
        $("pairNote").value = prior?.note ?? "";
        draw();
      });
      pick.disabled = selected.size === 2 && !selected.has(s.id);
      actions.append(pick, button("Edit", () => {
        editor(s);
        $("quote").focus();
      }), button("Delete", () => {
        if (!confirm("Delete this statement and its comparisons?")) return;
        stop();
        book.statements = book.statements.filter(x => x.id !== s.id);
        book.pairs = book.pairs.filter(p => p.left !== s.id && p.right !== s.id);
        if (editing === s.id) editor();
        if (selected.has(s.id)) resetPair();
        draw();
      }));
    }
    el.append(actions);
    return el;
  }
  function draw() {
    const query = $("findStatement").value.trim().toLowerCase();
    const matches = text => text.toLowerCase().includes(query);
    const visible = s => !$("reviewedOnly").checked || s.status === "Reviewed";
    const hit = s => matches(description(s) + " " + s.quote);
    const rows = book.statements.filter(s => visible(s) && hit(s));
    const digest = $("digest");
    digest.replaceChildren();
    for (const c of book.clips) {
      const reviewed = rows.filter(s => s.clipId === c.id && s.status === "Reviewed")
        .sort((a,b) => a.startMs - b.startMs);
      if (!reviewed.length) continue;
      digest.append(node("h3", c.label));
      for (const s of reviewed) {
        const line = s.quote.split("\n")[0].slice(0, 120);
        digest.append(button((s.startMs / 1000).toFixed(3) + " s · " + s.source +
          " · " + line + (line.length < s.quote.length ? "…" : ""), () => play(s)));
      }
    }
    if (!digest.childElementCount) digest.textContent = "No matching reviewed statements.";
    $("reviewCount").textContent = rows.length + " / " + book.statements.length + " statements";
    $("statements").replaceChildren(...rows.map(s => card(s, true)));
    $("compareReview").hidden = !selected.size;
    $("selected").replaceChildren(...Array.from(selected, id => card(statement(id), false)));
    $("savePair").disabled = selected.size !== 2;
    $("pairs").replaceChildren();
    for (const p of book.pairs) {
      const a = statement(p.left), b = statement(p.right);
      if (!visible(a) || !visible(b) || !(hit(a) || hit(b) || matches(p.note))) continue;
      const group = node("article", "");
      const sides = node("div", "");
      sides.className = "sides";
      sides.append(card(a, false), card(b, false));
      group.append(node("strong", "Comparison"), node("p", p.note), sides,
        button("Edit note", () => {
          resetPair();
          selected.add(p.left);
          selected.add(p.right);
          $("pairNote").value = p.note;
          draw();
          $("pairNote").focus();
        }), button("Delete comparison", () => {
          if (!confirm("Delete this comparison?")) return;
          book.pairs = book.pairs.filter(x => x !== p);
          resetPair();
          draw();
        }));
      $("pairs").append(group);
    }
  }
  $("attach").onclick = async () => {
    const {file, video} = current();
    const token = ++revision;
    try {
      const id = await fingerprint(file);
      if (token !== revision || current().file !== file || current().busy) return;
      const durationMs = Math.round(video.duration * 1000);
      let c = clip(id);
      if (!c) {
        if (book.clips.length >= 100) return say("This review already contains 100 clips.");
        c = {id, label: "Clip " + (book.clips.length + 1), durationMs, bookmarksMs: []};
        book.clips.push(c);
      } else if (c.durationMs !== durationMs) return say("Clip duration differs from the saved review.");
      linked = id;
      files.set(id, file);
      syncMarks(true);
      editor();
      draw();
      say(c.label + " linked · " + id.slice(0, 10) + " · " + files.size + " of " + book.clips.length + " sources linked");
    } catch { say("Could not link this clip."); }
  };
  function syncMarks(merge = false) {
    const c = clip(linked);
    if (!c || !current().analyzed) return;
    if (merge) restore(c.bookmarksMs);
    c.bookmarksMs = current().marks;
  }
  function markChanged() {
    if (editing) $("reviewState").value = "Unreviewed";
  }
  for (const id of ["fromMs", "toMs", "quote", "sourceType"]) $(id).oninput = markChanged;
  function setTime(id) {
    const {video} = current();
    video.pause();
    $(id).value = Math.round(video.currentTime * 1000);
    markChanged();
  }
  $("inPoint").onclick = () => setTime("fromMs");
  $("outPoint").onclick = () => setTime("toMs");
  $("useVisual").onclick = () => {
    $("quote").value = current().visual;
    $("sourceType").value = "Inferred";
    $("reviewState").value = "Unreviewed";
    $("fromMs").value = 0;
    $("toMs").value = clip(linked).durationMs;
  };
  $("statementForm").onsubmit = e => {
    e.preventDefault();
    const c = clip(statement(editing)?.clipId ?? linked);
    const label = $("clipLabel").value.trim(), quote = $("quote").value.trim();
    const startMs = $("fromMs").valueAsNumber, endMs = $("toMs").valueAsNumber;
    if (!label || !quote || quote.length > 2000 || startMs >= endMs)
      return say("Enter a label, a statement and an end after the start.");
    if (!editing && book.statements.length >= 500) return say("This review already has 500 statements.");
    c.label = label;
    const s = {id: editing ?? newId(), clipId:c.id, startMs, endMs,
      source:$("sourceType").value, status:$("reviewState").value, quote};
    if (editing) Object.assign(statement(editing), s);
    else book.statements.push(s);
    stop();
    editor();
    draw();
    say("Statement saved in this tab. Save review to keep a copy.");
  };
  $("newStatement").onclick = () => editor();
  $("findStatement").oninput = $("reviewedOnly").onchange = draw;
  $("resetPair").onclick = () => { resetPair(); draw(); };
  $("savePair").onclick = () => {
    const [left,right] = selected, note = $("pairNote").value.trim();
    if (!note || !right) return say("Select two passages and enter a comparison note.");
    const prior = book.pairs.find(p => selected.has(p.left) && selected.has(p.right));
    if (prior) prior.note = note;
    else if (book.pairs.length < 500) book.pairs.push({id:newId(), left, right, note});
    else return say("This review already has 500 comparisons.");
    resetPair();
    draw();
    say("Comparison saved in this tab.");
  };
  function replace(data) {
    if (book.clips.length && !confirm("Replace this review? Unsaved changes will be lost.")) return;
    revision++;
    stop();
    files.clear();
    linked = null;
    book = data;
    $("findStatement").value = "";
    $("reviewedOnly").checked = false;
    resetPair();
    editor();
    draw();
    say(book.clips.length ? "Review opened. Use Relink source on a card to replay its passage." : "Review cleared.");
  }
  $("clearReview").onclick = () => replace(emptyReview());
  $("readReview").onclick = () => $("reviewFile").click();
  $("reviewFile").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    const token = ++revision;
    try {
      if (file.size > 16 * 1024 * 1024) throw Error();
      const data = parseReview(JSON.parse(await file.text()));
      if (token === revision) replace(data);
    } catch { if (token === revision) say("Invalid review file. Your review is unchanged."); }
  };
  $("writeReview").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(book)], {type:"application/json"}));
    a.download = "veritas-review.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 15000);
  };
  return {
    updateControls, syncMarks,
    detach() {
      revision++;
      linked = null;
      editor();
      stop();
      $("attach").disabled = true;
    },
  };
}
