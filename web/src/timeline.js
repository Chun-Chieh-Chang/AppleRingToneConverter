import { formatTrimTime, secondsToTicks, ticksToSeconds } from "./time-utils.js";

/**
 * Interactive, touch-first and keyboard-accessible timeline selector.
 * Supports both locked-duration window dragging and custom dual-handle range trimming.
 */
export function createTimeline(container, { onChange, onCommit } = {}) {
  let state = {
    mode: "locked",
    durationTicks: 6000,
    lengthTicks: 3000,
    startTicks: 0,
    endTicks: 3000,
    playheadTicks: null,
  };

  let drag = null;

  container.innerHTML = `
    <div class="timeline-header">
      <span class="timeline-hint"></span>
    </div>
    <div class="timeline-track" role="group" aria-label="鈴聲區間時間軸">
      <div class="timeline-rail"></div>
      <div class="timeline-selection"></div>
      <div class="timeline-playhead" hidden></div>
      <button type="button" class="timeline-handle timeline-handle-locked" aria-label="拖動 30 秒鈴聲區間"></button>
      <button type="button" class="timeline-handle timeline-handle-start" aria-label="調整起點時間" hidden></button>
      <button type="button" class="timeline-handle timeline-handle-end" aria-label="調整終點時間" hidden></button>
    </div>
  `;

  const hintEl = container.querySelector(".timeline-hint");
  const trackEl = container.querySelector(".timeline-track");
  const selectionEl = container.querySelector(".timeline-selection");
  const playheadEl = container.querySelector(".timeline-playhead");
  const lockedHandleEl = container.querySelector(".timeline-handle-locked");
  const startHandleEl = container.querySelector(".timeline-handle-start");
  const endHandleEl = container.querySelector(".timeline-handle-end");

  function getSelection() {
    return {
      start: ticksToSeconds(state.startTicks),
      end: ticksToSeconds(state.endTicks),
    };
  }

  function pointerToTicks(clientX) {
    const rect = trackEl.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = (clientX - rect.left) / rect.width;
    return Math.round(Math.min(Math.max(ratio, 0), 1) * state.durationTicks);
  }

  function render() {
    const { mode, durationTicks, startTicks, endTicks, playheadTicks } = state;
    const safeDuration = Math.max(durationTicks, 1);
    const leftPct = (100 * startTicks) / safeDuration;
    const widthPct = Math.max((100 * (endTicks - startTicks)) / safeDuration, 0.5);

    selectionEl.style.left = `${leftPct}%`;
    selectionEl.style.width = `${widthPct}%`;

    const startText = formatTrimTime(ticksToSeconds(startTicks));
    const endText = formatTrimTime(ticksToSeconds(endTicks));

    if (mode === "locked") {
      hintEl.textContent = "左右拖曳整段 30 秒選取框，或使用方向鍵微調起點";
      lockedHandleEl.hidden = false;
      startHandleEl.hidden = true;
      endHandleEl.hidden = true;

      lockedHandleEl.style.left = `${leftPct}%`;
      lockedHandleEl.style.width = `${widthPct}%`;
      lockedHandleEl.setAttribute("role", "slider");
      lockedHandleEl.setAttribute("aria-valuemin", "0");
      lockedHandleEl.setAttribute(
        "aria-valuemax",
        String(ticksToSeconds(Math.max(0, durationTicks - state.lengthTicks)))
      );
      lockedHandleEl.setAttribute("aria-valuenow", String(ticksToSeconds(startTicks)));
      lockedHandleEl.setAttribute("aria-valuetext", `${startText} 至 ${endText}`);
    } else {
      hintEl.textContent = "左右拖曳起點與終點滑塊，自訂剪輯區間";
      lockedHandleEl.hidden = true;
      startHandleEl.hidden = false;
      endHandleEl.hidden = false;

      startHandleEl.style.left = `${leftPct}%`;
      endHandleEl.style.left = `${(100 * endTicks) / safeDuration}%`;

      startHandleEl.setAttribute("role", "slider");
      startHandleEl.setAttribute("aria-valuemin", "0");
      startHandleEl.setAttribute("aria-valuemax", String(ticksToSeconds(Math.max(0, endTicks - 10))));
      startHandleEl.setAttribute("aria-valuenow", String(ticksToSeconds(startTicks)));
      startHandleEl.setAttribute("aria-valuetext", `起點 ${startText}`);

      endHandleEl.setAttribute("role", "slider");
      endHandleEl.setAttribute("aria-valuemin", String(ticksToSeconds(startTicks + 10)));
      endHandleEl.setAttribute("aria-valuemax", String(ticksToSeconds(durationTicks)));
      endHandleEl.setAttribute("aria-valuenow", String(ticksToSeconds(endTicks)));
      endHandleEl.setAttribute("aria-valuetext", `終點 ${endText}`);
    }

    if (typeof playheadTicks === "number" && Number.isFinite(playheadTicks)) {
      const clamped = Math.min(Math.max(playheadTicks, 0), safeDuration);
      playheadEl.hidden = false;
      playheadEl.style.left = `${(100 * clamped) / safeDuration}%`;
    } else {
      playheadEl.hidden = true;
    }
  }

  function applyLockedPosition(targetStartTicks) {
    const maxStart = Math.max(0, state.durationTicks - state.lengthTicks);
    const clamped = Math.min(Math.max(Math.round(targetStartTicks), 0), maxStart);
    state.startTicks = clamped;
    state.endTicks = clamped + state.lengthTicks;
  }

  function applyCustomHandle(kind, targetTicks) {
    const minGap = 10; // 0.1s minimum gap when dragging
    if (kind === "start") {
      state.startTicks = Math.min(
        Math.max(Math.round(targetTicks), 0),
        Math.max(0, state.endTicks - minGap)
      );
    } else {
      state.endTicks = Math.max(
        Math.min(Math.round(targetTicks), state.durationTicks),
        Math.min(state.durationTicks, state.startTicks + minGap)
      );
    }
  }

  trackEl.addEventListener("pointerdown", (event) => {
    if (drag || !event.isPrimary || event.button !== 0) return;

    const pos = pointerToTicks(event.clientX);
    if (state.mode === "locked") {
      const insideSelection = pos >= state.startTicks && pos <= state.endTicks;
      const offset = insideSelection ? pos - state.startTicks : Math.round(state.lengthTicks / 2);
      drag = {
        id: event.pointerId,
        kind: "locked",
        offset,
        origStart: state.startTicks,
        origEnd: state.endTicks,
      };
      lockedHandleEl.focus({ preventScroll: true });
      trackEl.setPointerCapture(event.pointerId);
      applyLockedPosition(pos - offset);
    } else {
      let kind;
      if (event.target === startHandleEl) {
        kind = "start";
      } else if (event.target === endHandleEl) {
        kind = "end";
      } else {
        kind = Math.abs(pos - state.startTicks) <= Math.abs(pos - state.endTicks) ? "start" : "end";
      }
      drag = {
        id: event.pointerId,
        kind,
        offset: 0,
        origStart: state.startTicks,
        origEnd: state.endTicks,
      };
      (kind === "start" ? startHandleEl : endHandleEl).focus({ preventScroll: true });
      trackEl.setPointerCapture(event.pointerId);
      applyCustomHandle(kind, pos);
    }

    render();
    onChange?.(getSelection());
  });

  trackEl.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const pos = pointerToTicks(event.clientX);
    if (drag.kind === "locked") {
      applyLockedPosition(pos - drag.offset);
    } else {
      applyCustomHandle(drag.kind, pos);
    }
    render();
    onChange?.(getSelection());
  });

  function finishDrag(event, cancelled = false) {
    if (!drag || drag.id !== event.pointerId) return;
    if (cancelled) {
      state.startTicks = drag.origStart;
      state.endTicks = drag.origEnd;
      drag = null;
      render();
      onChange?.(getSelection());
      return;
    }

    const pos = pointerToTicks(event.clientX);
    if (drag.kind === "locked") {
      applyLockedPosition(pos - drag.offset);
    } else {
      applyCustomHandle(drag.kind, pos);
    }
    const changed = state.startTicks !== drag.origStart || state.endTicks !== drag.origEnd;
    drag = null;
    render();
    onChange?.(getSelection());
    if (changed) {
      onCommit?.(getSelection());
    }
  }

  trackEl.addEventListener("pointerup", (event) => finishDrag(event, false));
  trackEl.addEventListener("pointercancel", (event) => finishDrag(event, true));

  function handleKeydown(kind, event) {
    const step = event.shiftKey ? 10 : 100; // 0.1s or 1.0s
    const prevStart = state.startTicks;
    const prevEnd = state.endTicks;

    let handled = true;
    if (kind === "locked") {
      const maxStart = Math.max(0, state.durationTicks - state.lengthTicks);
      if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
        applyLockedPosition(state.startTicks - step);
      } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
        applyLockedPosition(state.startTicks + step);
      } else if (event.key === "Home") {
        applyLockedPosition(0);
      } else if (event.key === "End") {
        applyLockedPosition(maxStart);
      } else {
        handled = false;
      }
    } else {
      if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
        applyCustomHandle(kind, (kind === "start" ? state.startTicks : state.endTicks) - step);
      } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
        applyCustomHandle(kind, (kind === "start" ? state.startTicks : state.endTicks) + step);
      } else if (event.key === "Home") {
        applyCustomHandle(kind, 0);
      } else if (event.key === "End") {
        applyCustomHandle(kind, state.durationTicks);
      } else {
        handled = false;
      }
    }

    if (!handled) return;
    event.preventDefault();
    render();
    if (state.startTicks !== prevStart || state.endTicks !== prevEnd) {
      const selection = getSelection();
      onChange?.(selection);
      onCommit?.(selection);
    }
  }

  lockedHandleEl.addEventListener("keydown", (e) => handleKeydown("locked", e));
  startHandleEl.addEventListener("keydown", (e) => handleKeydown("start", e));
  endHandleEl.addEventListener("keydown", (e) => handleKeydown("end", e));

  return {
    update({ mode, duration, start, end, lockedDuration = 30 }) {
      state.mode = mode;
      state.durationTicks = Math.max(1, secondsToTicks(duration));
      state.lengthTicks = Math.min(state.durationTicks, secondsToTicks(lockedDuration));
      state.startTicks = Math.min(Math.max(0, secondsToTicks(start)), state.durationTicks);
      state.endTicks = Math.min(Math.max(state.startTicks, secondsToTicks(end)), state.durationTicks);
      render();
    },
    setPlayhead(seconds) {
      state.playheadTicks = typeof seconds === "number" && Number.isFinite(seconds)
        ? secondsToTicks(Math.max(0, seconds))
        : null;
      render();
    },
  };
}
