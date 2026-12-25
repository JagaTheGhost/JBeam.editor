/**
 * Formats validated feedback reports into consistent GitHub issue markdown.
 */

export function formatGitHubIssueBody(report, { fingerprint = null, algoVersion = null } = {}) {
  const ctx = report.diagnostics?.context;
  const lines = [
    '### Report Information',
    `- **Application version:** ${report.appVersion}`,
    `- **Distribution channel:** ${report.distributionChannel}`,
    `- **Report type:** ${report.category}`,
    ...(ctx
      ? [
          `- **OS:** ${ctx.platform} ${ctx.osRelease} (${ctx.arch})`,
          `- **Electron / Chromium:** ${ctx.electronVersion} / ${ctx.chromiumVersion}`
        ]
      : []),
    '',
    '### User Description',
    report.description
  ];

  if (report.stepsToReproduce) {
    lines.push('', '### Reproduction Steps', report.stepsToReproduce);
  }
  if (report.expectedBehavior) {
    lines.push('', '### Expected Behaviour', report.expectedBehavior);
  }
  if (report.actualBehavior) {
    lines.push('', '### Actual Behaviour', report.actualBehavior);
  }

  if (report.includeHardwareSpecs && report.hardwareSpecs) {
    const hw = report.hardwareSpecs;
    lines.push(
      '',
      '### Hardware Specifications',
      `- **CPU:** ${hw.cpu || 'Unknown'}`,
      `- **GPU:** ${hw.gpu || 'Unknown'}`,
      `- **RAM:** ${hw.ram || 'Unknown'}`,
      `- **VRAM:** ${hw.vram || 'Unknown'}`
    );
  }

  if (report.includeDiagnostics && report.diagnostics) {
    const entries = report.diagnostics.entries || [];
    lines.push('', '### Diagnostic Information');
    if (entries.length === 0) {
      lines.push('_User consented to diagnostics; no recent warning/error log entries were attached._');
    } else {
      lines.push('<details>', `<summary>Recent sanitized logs (${entries.length} entries)</summary>`, '', '```text');
      for (const e of entries) {
        lines.push(`[${e.ts}] [${e.level.toUpperCase()}] [${e.subsystem}/${e.category}] ${e.message}`);
        if (e.stack) {
          lines.push(e.stack);
        }
      }
      lines.push('```', '</details>');
    }
  } else {
    lines.push('', '### Diagnostic Information', '_Not included (user opted out)._');
  }

  if (fingerprint) {
    lines.push('', '### Error Signature', `\`${fingerprint}\` (algo: ${algoVersion || 'v1'})`);
  }

  return lines.join('\n');
}

export function formatGitHubCommentBody(report, { isRegression = false, fingerprint = null } = {}) {
  const ctx = report.diagnostics?.context;
  const lines = [
    isRegression
      ? '### Additional Report (Possible Regression on Closed Issue)'
      : '### Additional User Report',
    `- **Application version:** ${report.appVersion}`,
    `- **Distribution channel:** ${report.distributionChannel}`,
    `- **Report type:** ${report.category}`,
    ...(ctx
      ? [`- **OS:** ${ctx.platform} ${ctx.osRelease} (${ctx.arch})`]
      : []),
    '',
    '#### Description',
    report.description
  ];

  if (report.stepsToReproduce) {
    lines.push('', '#### Reproduction Steps', report.stepsToReproduce);
  }

  if (report.includeHardwareSpecs && report.hardwareSpecs) {
    const hw = report.hardwareSpecs;
    lines.push(
      '',
      '#### Hardware Specifications',
      `- **CPU:** ${hw.cpu || 'Unknown'}`,
      `- **GPU:** ${hw.gpu || 'Unknown'}`,
      `- **RAM:** ${hw.ram || 'Unknown'}`,
      `- **VRAM:** ${hw.vram || 'Unknown'}`
    );
  }

  if (report.includeDiagnostics && report.diagnostics?.entries?.length > 0) {
    const entries = report.diagnostics.entries.slice(0, 15);
    lines.push(
      '',
      '<details>',
      `<summary>Sanitized diagnostic excerpt (${entries.length} entries)</summary>`,
      '',
      '```text'
    );
    for (const e of entries) {
      lines.push(`[${e.ts}] [${e.level.toUpperCase()}] [${e.subsystem}/${e.category}] ${e.message}`);
    }
    lines.push('```', '</details>');
  }

  if (fingerprint) {
    lines.push('', `**Error Signature:** \`${fingerprint}\``);
  }

  return lines.join('\n');
}
