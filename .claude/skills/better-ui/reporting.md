# Reporting

Use this format for a standalone UI polish review. Group findings by principle and order by severity. Use one row per root cause and include each affected location.

- **HIGH** when the defect breaks an interaction, such as a pressed state that leaves a control unusable.
- **MEDIUM** for a behavior defect such as an overlay moving the background, or a recurring visible inconsistency.
- **LOW** for isolated polish.

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |

Use `path/to/file:line` for the location. Explain the visible or behavioral impact in the last column. Report which platforms, themes, and states were checked and mark unexercised behavior as `Not verified`. End with `Block` if a high-severity issue remains, or `Approve` when the reviewed scope was verified and no high-severity issue remains. For incomplete verification, state the remaining gap. When there are no findings, say so.
