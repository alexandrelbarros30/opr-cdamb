<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Load SEI content scripts on demand, only into same-origin frames missing a live relay; keep idle browsing free of extension DOM scans and never reload SEI tabs merely to restore messaging.
- Cache annotation-column discovery only within one process-list read so large lists avoid repeated table scans without retaining stale DOM state.
- Internal-block inclusion must wait on visible dialog closure, not retained hidden rows or fixed sleeps; a missing response or timeout must never count as success.
- Internal-block quick search and closure checks execute only in frame 0, inspecting visible same-origin dialog frames synchronously and returning captured alerts together; unrelated navigating frames must not hold the queue.
- Confirm internal-block process opening concurrently across all SEI tabs, including reused tabs, after one search submission; this avoids serial tab waits and duplicate searches.
- After internal-block inclusion, reopen the exact visible process row link and retain the confirmed process tab as the next quick-search origin; this follows SEI navigation without fabricated URLs or list-page searches.
- Post-inclusion link discovery traverses visible same-origin documents synchronously from frame 0, including frameset frames without rectangles, and clicks only one matching real process link; this avoids duplicate clicks and waits on unrelated frames.
- Internal-block row selection and OK run inside the dialog's own frame (all frames probed); before clicking, that frame writes a per-attempt receipt to the top frame, which is read first on each probe, because frame-0-only selection failed in real SEI and lost iframe replies must not repeat OK.
