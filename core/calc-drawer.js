(function () {
  window.LabCore = window.LabCore || {};

  const MAX_HISTORY_ITEMS = 40;

  function initCalculatorDrawer() {
    const calcDrawer = document.getElementById("calculatorDrawer");
    const calcInput = document.getElementById("calcInput");
    const calcResult = document.getElementById("calcResult");
    const calcHistory = document.getElementById("calcHistory");
    const calcToggleBtn = document.getElementById("calcToggleBtn");
    const closeCalcBtn = document.getElementById("closeCalcBtn");
    const { utils } = window.LabCore;

    function isOpen() {
      return Boolean(calcDrawer && !calcDrawer.classList.contains("hidden"));
    }

    function open() {
      if (!calcDrawer) return;
      calcDrawer.classList.remove("hidden");
      if (calcInput) calcInput.focus();
    }

    function close() {
      if (!calcDrawer) return;
      calcDrawer.classList.add("hidden");
    }

    function toggle() {
      if (isOpen()) close();
      else open();
    }

    function evaluateCalc() {
      if (!calcInput || !calcResult) return;
      const expr = calcInput.value.trim();
      if (!expr) return;
      try {
        const res = window.math.evaluate(expr);
        const formatted =
          typeof res === "number"
            ? Number(res.toPrecision(10)).toString()
            : res.toString();
        calcResult.dataset.isError = "false";
        calcResult.textContent = `= ${formatted}`;
        if (calcHistory) {
          const entry = document.createElement("div");
          entry.className = "calc-history-item";
          entry.textContent = `${expr} = ${formatted}`;
          entry.title = expr;
          entry.addEventListener("click", () => {
            calcInput.value = expr;
            calcInput.focus();
          });
          calcHistory.appendChild(entry);
          while (calcHistory.children.length > MAX_HISTORY_ITEMS) {
            calcHistory.removeChild(calcHistory.firstChild);
          }
          calcHistory.scrollTop = calcHistory.scrollHeight;
        }
      } catch (_) {
        calcResult.dataset.isError = "true";
        calcResult.textContent = utils.t("ui.calcError");
      }
    }

    function refreshLocale() {
      if (calcResult && calcResult.dataset.isError === "true") {
        calcResult.textContent = utils.t("ui.calcError");
      }
    }

    if (calcToggleBtn) calcToggleBtn.addEventListener("click", toggle);
    if (closeCalcBtn) closeCalcBtn.addEventListener("click", close);

    if (calcInput) {
      calcInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") evaluateCalc();
      });
    }

    document.querySelectorAll(".calc-keypad button").forEach(btn => {
      btn.addEventListener("click", () => {
        const action = btn.dataset.action;
        const insert = btn.dataset.insert;
        if (action === "clear") {
          if (calcInput) calcInput.value = "";
          if (calcResult) {
            calcResult.dataset.isError = "false";
            calcResult.textContent = "= 0";
          }
        } else if (action === "eval") {
          evaluateCalc();
        } else if (insert && calcInput) {
          calcInput.value += insert;
          calcInput.focus();
        }
      });
    });

    return { open, close, toggle, isOpen, refreshLocale };
  }

  window.LabCore.calc = { init: initCalculatorDrawer };
})();
