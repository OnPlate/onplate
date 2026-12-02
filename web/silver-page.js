/* Local Silver demo. No wallet. Prefixes of a dropped JPEG. */
(function () {
  var P = window.OnPlate;
  var CHUNK = 18432;
  var fileBytes = null;
  var note = document.getElementById("note");
  var view = document.getElementById("view");
  var lastUrl = "";

  function say(text) {
    note.textContent = text || "";
  }

  function show(bytes, label) {
    var type = P.sniff(bytes);
    if (!type) {
      say(label + " is not a picture yet.");
      view.hidden = true;
      return;
    }
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(new Blob([bytes], { type: type }));
    view.src = lastUrl;
    view.hidden = false;
    say(label);
  }

  function cut(n) {
    var slice, pre, pieces;
    if (!fileBytes) {
      say("Choose a JPEG.");
      return;
    }
    if (!n) {
      show(fileBytes, "Finished file, " + fileBytes.length + " bytes.");
      return;
    }
    pieces = Math.ceil(fileBytes.length / CHUNK);
    slice = fileBytes.subarray(0, Math.min(fileBytes.length, n * CHUNK));
    pre = P.jpegPrefix(slice);
    if (!pre) {
      say("Piece " + n + " is not a complete scan yet. A baseline JPEG needs the finished file.");
      return;
    }
    show(pre, n + " of " + pieces + " pieces, " + pre.length + " bytes of a complete scan.");
  }

  document.getElementById("file").addEventListener("change", function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    file.arrayBuffer().then(function (buf) {
      fileBytes = new Uint8Array(buf);
      cut(1);
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll("button[data-pc]"), function (btn) {
    btn.addEventListener("click", function () {
      cut(Number(btn.getAttribute("data-pc") || "0"));
    });
  });
}());
