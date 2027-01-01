/** Scoped CSS for @bundsh/skills-manager using DSH --dsw-* theme tokens. */

const STYLE_ID = 'bundsh-skills-manager-style'

const CSS = `
.bsm-main-panel{box-sizing:border-box;height:100%;min-height:0;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:24px clamp(20px,4vw,44px) 48px}
.bsm-main-panel>*{width:100%;max-width:980px}
.bsm-root{display:flex;flex-direction:column;gap:16px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45}
.bsm-header{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px}
.bsm-title-block{display:flex;flex-direction:column;gap:3px;min-width:0}
.bsm-title{margin:0;font-size:20px;font-weight:600;line-height:1.25;color:var(--dsw-alias-label-primary)}
.bsm-subtitle{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.bsm-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.bsm-tabs-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-bottom:8px;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.bsm-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border-radius:var(--dsw-radius-md,8px);font-size:12px;border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1)}
.bsm-banner-ok{border-color:rgba(34,197,94,0.35);color:var(--dsw-alias-label-primary)}
.bsm-banner-err{border-color:rgba(239,68,68,0.45);color:var(--dsw-alias-state-error-primary,#ef4444)}
.bsm-summary{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:8px 12px;border-radius:var(--dsw-radius-md,8px);border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);font-size:12px;color:var(--dsw-alias-label-secondary)}
.bsm-summary strong{color:var(--dsw-alias-label-primary);font-weight:600}
.bsm-placement{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.bsm-panel{display:flex;flex-direction:column;gap:16px}
.bsm-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.bsm-search{flex:1;min-width:200px}
.bsm-select{height:30px;padding:0 10px;border-radius:var(--dsw-radius-sm,6px);border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;outline:none}
.bsm-groups{display:flex;flex-direction:column;gap:10px}
.bsm-group{border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.bsm-group-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2,transparent);border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.bsm-group-head-collapsed{border-bottom:none}
.bsm-group-toggle{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;flex:1;background:none;border:none;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
.bsm-group-title{font-weight:600;font-size:13px;color:var(--dsw-alias-label-primary);white-space:nowrap}
.bsm-icon{flex:none;color:var(--dsw-alias-label-secondary)}
.bsm-icon-letter{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:4px;border:1px solid currentColor;font-weight:700;line-height:1}
.bsm-linked{display:inline-flex;align-items:center;gap:5px}
.bsm-group-path{flex:1 1 120px;min-width:0;font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.bsm-group-meta{display:flex;align-items:center;gap:8px;flex-shrink:0}
.bsm-list{display:flex;flex-direction:column}
.bsm-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:10px 12px;border-bottom:0.5px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.bsm-row:last-child{border-bottom:none}
.bsm-row-main{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.bsm-row-top{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.bsm-skill-name{font-weight:600;font-size:13px;color:var(--dsw-alias-label-primary)}
.bsm-skill-name-muted{color:var(--dsw-alias-label-tertiary)}
.bsm-skill-desc{font-size:12px;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bsm-skill-err{font-size:11px;color:var(--dsw-alias-state-error-primary,#ef4444)}
.bsm-row-actions{display:flex;align-items:center;gap:8px;flex-shrink:0;padding-top:2px}
.bsm-tok{font-size:11px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-tertiary);padding:1px 6px;border-radius:4px;border:0.5px solid var(--dsw-alias-border-l2)}
.bsm-empty{padding:28px 16px;text-align:center;color:var(--dsw-alias-label-tertiary);font-size:13px;border:0.5px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px)}
.bsm-modal-wide{width:min(760px,92vw)!important;max-width:92vw!important}
.bsm-spoken{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.bsm-field{display:flex;flex-direction:column;gap:5px;margin-bottom:12px}
.bsm-label{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.bsm-input,.bsm-textarea{box-sizing:border-box;width:100%;border-radius:var(--dsw-radius-sm,6px);border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:7px 10px;outline:none}
.bsm-input:focus,.bsm-textarea:focus,.bsm-select:focus{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}
.bsm-textarea{min-height:180px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.5}
.bsm-pre{margin:0;padding:12px;border-radius:var(--dsw-radius-sm,6px);border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,0.06));font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:360px;overflow:auto}
.bsm-detail-grid{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.bsm-detail-meta{font-size:11px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all;margin-bottom:10px}
.bsm-dropzone{border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);padding:20px;text-align:center;font-size:12px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2,transparent);display:flex;flex-direction:column;align-items:center;gap:10px}
.bsm-checkbox-row{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-bottom:12px}
.bsm-check-label{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}
.bsm-section{display:flex;flex-direction:column;gap:10px}
.bsm-section-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.bsm-section-title{margin:0;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.bsm-inline-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bsm-inline-form .bsm-input{flex:1;min-width:220px}
.bsm-settings-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1)}
.bsm-settings-label{display:flex;flex-direction:column;gap:2px}
.bsm-settings-title{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}
.bsm-settings-desc{font-size:12px;color:var(--dsw-alias-label-secondary)}
.bsm-modal-footer{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.bsm-chev{display:inline-block;transition:transform 120ms ease;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.bsm-chev-open{transform:rotate(90deg)}
.bsm-btn-danger{color:var(--dsw-alias-state-error-primary,#ef4444)!important;border-color:rgba(239,68,68,0.4)!important}
`

export function ensureStyles(): void {
  if (typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  ;(document.head ?? document.documentElement).appendChild(style)
}
