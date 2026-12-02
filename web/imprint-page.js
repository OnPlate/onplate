/* Keyless imprint viewer. Reads seedBytes. Never sends. */
(function () {
  var P = window.OnPlate;
  var I = window.OnPlateImprint;
  var K = window.OnPlateKeccak;
  var note = document.getElementById("note");
  var meta = document.getElementById("meta");
  var canvas = document.getElementById("view");
  var loadBtn = document.getElementById("load");

  function sel(sig) {
    return "0x" + K.hex(K.keccak256(P.utf8(sig))).slice(0, 8);
  }

  function say(text) {
    if (note) note.textContent = text || "";
  }

  function paint(rgb, w, h) {
    var ctx, img, x, y, i, scale;
    if (!canvas || !canvas.getContext) return;
    scale = w >= 512 ? 1 : w >= 256 ? 1 : w >= 128 ? 2 : 4;
    canvas.width = w * scale;
    canvas.height = h * scale;
    ctx = canvas.getContext("2d");
    img = ctx.createImageData(w, h);
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = (y * w + x) * 4;
        img.data[i] = rgb[(y * w + x) * 3];
        img.data[i + 1] = rgb[(y * w + x) * 3 + 1];
        img.data[i + 2] = rgb[(y * w + x) * 3 + 2];
        img.data[i + 3] = 255;
      }
    }
    ctx.imageSmoothingEnabled = false;
    var tmp = document.createElement("canvas");
    tmp.width = w;
    tmp.height = h;
    tmp.getContext("2d").putImageData(img, 0, 0);
    ctx.drawImage(tmp, 0, 0, w * scale, h * scale);
  }

  function load() {
    var factory = P.parseAddr(document.getElementById("factory").value);
    var id = Number(document.getElementById("id").value);
    var chain = P.chainOf();
    if (!factory) { say("Enter the imprint factory address."); return; }
    if (!id || id < 1) { say("Enter an imprint id."); return; }
    say("Reading the seed…");
    var data = sel("seedBytes(uint256)") + P.pad256(id);
    P.agree(chain, factory, data).then(function (hex) {
      var seed = P.decodeBytes(hex);
      var pic, extra;
      if (!seed || !seed.length) {
        say("The chain did not return a seed for that id.");
        return;
      }
      try {
        pic = I.decode(seed);
      } catch (e) {
        say("The seed is not a valid OPIM photograph.");
        return;
      }
      paint(pic.rgb, pic.width, pic.height);
      say("Reconstructed from " + seed.length + " on-chain bytes.");
      extra = "";
      if (pic.native) extra += " native " + pic.native;
      if (pic.q) extra += " q" + pic.q;
      if (meta) meta.textContent = pic.width + "×" + pic.height + extra + " from seed " + seed.length + " bytes.";
    }).catch(function () {
      say("The chain did not return a seed for that id.");
    });
  }

  if (loadBtn) loadBtn.addEventListener("click", load);
  var q = new URLSearchParams(location.search);
  var factoryEl = document.getElementById("factory");
  var idEl = document.getElementById("id");
  if (factoryEl && q.get("factory")) factoryEl.value = q.get("factory");
  if (idEl && q.get("id")) idEl.value = q.get("id");
  if (factoryEl && factoryEl.value && idEl && Number(idEl.value) >= 1) load();
})();
