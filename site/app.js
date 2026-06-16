/* Capstones showcase — render project cards, filter, reveal-on-scroll. */
(function () {
  "use strict";
  // Mark JS active so the reveal animation's hidden state only applies with JS.
  document.documentElement.classList.add("js");
  var data = window.CAPSTONES || [];
  var grid = document.getElementById("grid");

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function reviewRow(kClass, kLabel, valClass, valText) {
    var row = el("div", "review__row");
    row.appendChild(el("span", "review__k " + kClass, kLabel));
    row.appendChild(el("span", valClass, valText));
    return row;
  }

  function card(p) {
    var c = el("article", "card reveal" + (p.clean ? " card--clean" : ""));
    c.setAttribute("data-cat", p.cat);

    var top = el("div", "card__top");
    top.appendChild(el("span", "card__no", p.n));
    top.appendChild(el("span", "card__area", p.area));
    c.appendChild(top);

    c.appendChild(el("h3", "card__name", p.name));
    c.appendChild(el("p", "card__tag", p.tagline));

    var stack = el("div", "card__stack");
    p.stack.forEach(function (t) { stack.appendChild(el("span", "tech", t)); });
    c.appendChild(stack);

    var review = el("div", "review");
    if (p.clean) {
      review.appendChild(reviewRow("review__k--fixed", "REVIEW", "review__fixed", p.caught));
      review.appendChild(reviewRow("review__k--fixed", "VERIFIED", "review__fixed", p.fixed));
    } else {
      review.appendChild(reviewRow("review__k--caught", "REVIEW CAUGHT", "review__caught", p.caught));
      review.appendChild(reviewRow("review__k--fixed", "FIXED", "review__fixed", p.fixed));
    }
    c.appendChild(review);

    var foot = el("div", "card__foot");
    foot.appendChild(el("span", "card__tests", p.tests));
    foot.appendChild(el("span", "stamp", p.clean ? "FIRST-PASS" : "PASS"));
    c.appendChild(foot);

    return c;
  }

  // render
  if (grid) {
    var frag = document.createDocumentFragment();
    data.forEach(function (p) { frag.appendChild(card(p)); });
    grid.appendChild(frag);
  }

  // filter
  var chips = document.querySelectorAll(".chip");
  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      var f = chip.getAttribute("data-filter");
      chips.forEach(function (x) {
        var on = x === chip;
        x.classList.toggle("is-active", on);
        x.setAttribute("aria-selected", on ? "true" : "false");
      });
      document.querySelectorAll(".card").forEach(function (c) {
        var show = f === "all" || c.getAttribute("data-cat") === f;
        c.style.display = show ? "" : "none";
      });
    });
  });

  // reveal on scroll
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("IntersectionObserver" in window)) {
    document.querySelectorAll(".reveal").forEach(function (n) { n.classList.add("in"); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    document.querySelectorAll(".reveal").forEach(function (n) { io.observe(n); });
  }
})();
