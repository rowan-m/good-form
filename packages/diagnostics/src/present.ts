import type { FieldRecord, FormTimeline } from '@good-form/parsers';
import type { Finding } from './types.js';

function buildObservedFieldHtml(field: FieldRecord): string {
  const tag = field.tag ?? 'input';
  const attrs: string[] = [];
  if (field.domId) attrs.push(`id="${field.domId}"`);
  if (field.name) attrs.push(`name="${field.name}"`);
  if (tag === 'input' && field.inputType) attrs.push(`type="${field.inputType}"`);
  if (field.autocompleteAttr !== undefined) {
    attrs.push(`autocomplete="${field.autocompleteAttr}"`);
  }
  if (field.isVisible === false) attrs.push('hidden');
  const attrSuffix = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  return `<${tag}${attrSuffix}>`;
}

function extractAttrValue(snippet: string | undefined, attrName: string): string | undefined {
  if (!snippet) return undefined;
  const marker = `${attrName}="`;
  const start = snippet.indexOf(marker);
  if (start < 0) return undefined;
  const valStart = start + marker.length;
  const end = snippet.indexOf('"', valStart);
  if (end < 0) return undefined;
  return snippet.slice(valStart, end);
}

function enrichBrokenLabelFor(title: string): Partial<Finding> | null {
  if (title.includes('Empty for=""')) {
    return {
      problemSummary: 'Empty attribute: for="" on <label>',
      fixSummary: 'Set for="..." to match the target input id',
      problemHighlights: ['for=""'],
    };
  }
  const forVal = extractAttrValue(title, 'for');
  const highlights = forVal ? [`for="${forVal}"`] : undefined;
  if (title.includes('matches a name attribute instead of an id')) {
    return {
      problemSummary: forVal
        ? `Broken link: for="${forVal}" matches name, not id`
        : 'Broken link: for attribute matches name instead of id',
      fixSummary: forVal
        ? `Add id="${forVal}" to the matching control`
        : 'Add a matching id to the target control',
      problemHighlights: highlights,
      fixHighlights: forVal ? [`id="${forVal}"`] : undefined,
    };
  }
  if (title.includes('points to a missing id')) {
    return {
      problemSummary: forVal
        ? `Broken link: for="${forVal}" has no matching id`
        : 'Broken link: for attribute points to a missing id',
      fixSummary: forVal
        ? `Add id="${forVal}" on the target control or fix for="..."`
        : 'Point for="..." to an existing control id',
      problemHighlights: highlights,
    };
  }
  if (title.includes('non-labelable element')) {
    return {
      problemSummary: forVal
        ? `Invalid target: for="${forVal}" is not a labelable control`
        : 'Invalid target: <label for> targets a non-labelable element',
      fixSummary: 'Point for="..." to an <input>, <select>, or <textarea> id',
      problemHighlights: highlights,
    };
  }
  return null;
}

function enrichUnlinkedLabel(finding: Finding): Partial<Finding> {
  const brokenFor = enrichBrokenLabelFor(finding.title);
  if (brokenFor) return brokenFor;
  if (finding.title.includes('heading over custom buttons')) {
    return {
      problemSummary: '<label> used as a heading over non-input buttons',
      fixSummary: 'Replace <label> with <fieldset><legend> or a heading + aria-labelledby',
      problemHighlights: ['<label', '</label>'],
      fixHighlights: ['<fieldset>', '<legend>'],
    };
  }
  const fixFor = extractAttrValue(finding.fixSnippet, 'for');
  const fixId = extractAttrValue(finding.fixSnippet, 'id');
  return {
    problemSummary: '<label> has no for attribute or nested control',
    fixSummary:
      fixFor && fixId
        ? `Add for="${fixFor}" on <label> and id="${fixId}" on the control`
        : 'Link <label for="..."> to a matching control id',
    problemHighlights: ['<label>'],
    fixHighlights: fixFor && fixId ? [`for="${fixFor}"`, `id="${fixId}"`] : undefined,
  };
}

function enrichAutocomplete(finding: Finding, field: FieldRecord | undefined): Partial<Finding> {
  const fixAc = extractAttrValue(finding.fixSnippet, 'autocomplete');
  if (finding.title.includes('on the <form> element')) {
    return {
      problemSummary: 'Ignored attribute: autocomplete="off" on <form>',
      fixSummary: 'Remove autocomplete="off" from <form> and set explicit field values',
      observedCode: finding.matchedHtml ? undefined : '<form autocomplete="off">',
      problemHighlights: ['autocomplete="off"'],
    };
  }
  if (finding.title.includes('Empty autocomplete=""')) {
    return {
      problemSummary: 'Empty attribute: autocomplete=""',
      fixSummary: fixAc ? `Set autocomplete="${fixAc}"` : 'Set a valid HTML autocomplete value',
      problemHighlights: ['autocomplete=""'],
      fixHighlights: fixAc ? [`autocomplete="${fixAc}"`] : undefined,
    };
  }
  if (field?.autocompleteAttr) {
    const rawAttr = `autocomplete="${field.autocompleteAttr}"`;
    const isOff = field.autocompleteAttr.trim().toLowerCase() === 'off';
    return {
      problemSummary: isOff
        ? 'Ignored attribute: autocomplete="off"'
        : `Invalid attribute: ${rawAttr}`,
      fixSummary: fixAc
        ? `Change to autocomplete="${fixAc}"`
        : 'Use a standard HTML autocomplete value',
      problemHighlights: [rawAttr],
      fixHighlights: fixAc ? [`autocomplete="${fixAc}"`] : undefined,
    };
  }
  if (finding.title.includes('placed in')) {
    return {
      problemSummary: 'Autocomplete token placed in id/name instead of autocomplete',
      fixSummary: fixAc ? `Add autocomplete="${fixAc}"` : 'Add an explicit autocomplete attribute',
      fixHighlights: fixAc ? [`autocomplete="${fixAc}"`] : undefined,
    };
  }
  return {
    problemSummary: 'Missing attribute: autocomplete',
    fixSummary: fixAc ? `Add autocomplete="${fixAc}"` : 'Add a standard HTML autocomplete value',
    fixHighlights: fixAc ? [`autocomplete="${fixAc}"`] : undefined,
  };
}

function enrichUnlabelledField(finding: Finding, field: FieldRecord | undefined): Partial<Finding> {
  const fixFor = extractAttrValue(finding.fixSnippet, 'for');
  if (field?.brokenAriaLabelledByIds && field.brokenAriaLabelledByIds.length > 0) {
    const rawAttr = field.ariaLabelledBy ? `aria-labelledby="${field.ariaLabelledBy}"` : undefined;
    return {
      problemSummary: `Broken reference: aria-labelledby missing id (${field.brokenAriaLabelledByIds.join(', ')})`,
      fixSummary: fixFor
        ? `Replace with a visible <label for="${fixFor}"> or point to an existing id`
        : 'Point aria-labelledby to an existing id or add a <label>',
      problemHighlights: rawAttr ? [rawAttr] : undefined,
    };
  }
  if (field?.ariaLabel && finding.severity === 'info') {
    return {
      problemSummary: `Uses aria-label="${field.ariaLabel}" without a visible <label>`,
      fixSummary: fixFor
        ? `Add a visible <label for="${fixFor}"> where layout allows`
        : 'Add a visible <label> where layout allows',
      problemHighlights: [`aria-label="${field.ariaLabel}"`],
    };
  }
  if (field?.placeholder) {
    return {
      problemSummary: `Placeholder-only input: placeholder="${field.placeholder}" (no <label>)`,
      fixSummary: fixFor
        ? `Add <label for="${fixFor}"> matching a unique id="${fixFor}"`
        : 'Add a visible <label for="..."> matching the input id',
      problemHighlights: [`placeholder="${field.placeholder}"`],
    };
  }
  return {
    problemSummary: 'Missing <label> and accessible name',
    fixSummary: fixFor
      ? `Add <label for="${fixFor}"> matching id="${fixFor}"`
      : 'Add a visible <label for="..."> matching the input id',
  };
}

function enrichUnstableIdentifier(
  field: FieldRecord | undefined,
  fixName: string | undefined,
): Partial<Finding> {
  const badVal = field?.domName || field?.domId || field?.name || '';
  const attrName = field?.hasDomName ? 'name' : 'id';
  return {
    problemSummary: badVal
      ? `Unstable generated attribute: ${attrName}="${badVal}"`
      : 'Unstable generated id or name attribute',
    fixSummary: fixName
      ? `Set a stable semantic name="${fixName}"`
      : 'Replace generated identifier with a stable semantic name',
    problemHighlights: badVal ? [`id="${badVal}"`, `name="${badVal}"`] : undefined,
    fixHighlights: fixName ? [`name="${fixName}"`] : undefined,
  };
}

function enrichIdentifierRules(finding: Finding, field: FieldRecord | undefined): Partial<Finding> {
  const fixName = extractAttrValue(finding.fixSnippet, 'name');
  const fixId = extractAttrValue(finding.fixSnippet, 'id');

  if (finding.ruleId === 'duplicate-field-id') {
    const dupId = field?.domId;
    return {
      problemSummary: dupId
        ? `Duplicate attribute: id="${dupId}" (used ${field?.duplicateIdCount ?? 2} times)`
        : 'Duplicate id attribute across multiple controls',
      fixSummary: 'Give each control a unique id and update its <label for="...">',
      problemHighlights: dupId ? [`id="${dupId}"`] : undefined,
    };
  }

  if (finding.ruleId === 'missing-field-name-or-id') {
    return {
      problemSummary: 'Missing attributes: both id and name',
      fixSummary:
        fixId && fixName
          ? `Add id="${fixId}" and name="${fixName}"`
          : 'Add stable id and name attributes',
      fixHighlights: fixId && fixName ? [`id="${fixId}"`, `name="${fixName}"`] : undefined,
    };
  }

  if (finding.ruleId === 'missing-field-name') {
    return {
      problemSummary: field?.domId
        ? `Missing attribute: name (only id="${field.domId}" is set)`
        : 'Missing attribute: name',
      fixSummary: fixName ? `Add name="${fixName}"` : 'Add a stable semantic name attribute',
      fixHighlights: fixName ? [`name="${fixName}"`] : undefined,
    };
  }

  if (finding.ruleId === 'unstable-field-identifier') {
    return enrichUnstableIdentifier(field, fixName);
  }

  const dupName = field?.domName;
  return {
    problemSummary: dupName
      ? `Duplicate attribute: name="${dupName}" shared by multiple fields`
      : 'Multiple fields share the same Chrome field signature',
    fixSummary: 'Give each distinct control a unique semantic name and id',
    problemHighlights: dupName ? [`name="${dupName}"`] : undefined,
  };
}

function enrichRuntimeRules(
  finding: Finding,
  field: FieldRecord | undefined,
  form: FormTimeline,
): Partial<Finding> {
  if (finding.ruleId === 'aborted-form-parsing') {
    return {
      problemSummary: `Too few recognisable fields (${form.fields.length}) without explicit autocomplete`,
      fixSummary: 'Wrap inputs in <form> and add explicit HTML autocomplete attributes',
      observedCode: `Chrome stopped parsing (${form.fields.length} field(s), no explicit autocomplete)`,
    };
  }

  if (finding.ruleId === 'unowned-synthetic-form') {
    const sampleNames = form.fields
      .slice(0, 4)
      .map((f) => f.name || f.label || f.inputType || 'input')
      .join(', ');
    const more = form.fields.length > 4 ? `, +${form.fields.length - 4} more` : '';
    return {
      problemSummary: `${form.fields.length} inputs placed outside a <form> element`,
      fixSummary: 'Wrap each logical flow inside its own <form> with a submit button',
      observedCode: `Inputs outside <form>: ${sampleNames}${more}`,
    };
  }

  if (finding.ruleId === 'heuristic-misfire') {
    const isOtp = finding.title.includes('credit card CVC');
    return {
      problemSummary: isOtp
        ? 'Numeric input misclassified as credit card CVC (missing autocomplete="one-time-code")'
        : 'Login username misclassified as Address Email',
      fixSummary: isOtp
        ? 'Add autocomplete="one-time-code" and inputmode="numeric"'
        : 'Add autocomplete="username"',
      fixHighlights: isOtp
        ? ['autocomplete="one-time-code"', 'inputmode="numeric"']
        : ['autocomplete="username"'],
    };
  }

  if (finding.ruleId === 'field-skipped-on-fill') {
    const skipAttempt = field?.fillAttempts.find((a) => a.status === 'skipped');
    const reason = skipAttempt?.skipReason ?? 'skipped during fill';
    let fixSummary = 'Review field visibility, section, or initial value';
    if (finding.fixSnippet?.includes('shared-autofill')) {
      fixSummary = 'Add allow="shared-autofill" to the <iframe>';
    } else if (finding.fixSnippet?.includes('<fieldset>')) {
      fixSummary = 'Keep address fields in a separate section or form from card fields';
    } else if (finding.fixSnippet?.includes('display: none')) {
      fixSummary = 'Ensure the control is visible when autofill runs';
    }
    return {
      problemSummary: `Skipped on fill: ${reason}`,
      fixSummary: finding.fixSnippet ? fixSummary : undefined,
    };
  }

  if (finding.ruleId === 'save-or-import-blocked') {
    return {
      problemSummary: finding.title,
      observedCode: finding.explanation,
    };
  }

  if (finding.ruleId === 'devtools-form-issue') {
    return {
      problemSummary: finding.title.replace('Chrome DevTools form issue: ', 'DevTools issue: '),
    };
  }

  return {};
}

export function enrichFindingPresentation(
  finding: Finding,
  field: FieldRecord | undefined,
  form: FormTimeline,
): Finding {
  let derived: Partial<Finding> = {};
  switch (finding.ruleId) {
    case 'unlinked-label':
      derived = enrichUnlinkedLabel(finding);
      break;
    case 'missing-or-unrecognised-autocomplete':
      derived = enrichAutocomplete(finding, field);
      break;
    case 'unlabelled-field':
      derived = enrichUnlabelledField(finding, field);
      break;
    case 'duplicate-field-id':
    case 'missing-field-name-or-id':
    case 'missing-field-name':
    case 'unstable-field-identifier':
    case 'duplicate-field-signature':
      derived = enrichIdentifierRules(finding, field);
      break;
    case 'aborted-form-parsing':
    case 'unowned-synthetic-form':
    case 'heuristic-misfire':
    case 'field-skipped-on-fill':
    case 'save-or-import-blocked':
    case 'devtools-form-issue':
      derived = enrichRuntimeRules(finding, field, form);
      break;
    default:
      break;
  }

  const observedFallback =
    !finding.matchedHtml && !finding.observedCode && !derived.observedCode && field
      ? buildObservedFieldHtml(field)
      : undefined;

  return {
    ...finding,
    problemSummary: finding.problemSummary ?? derived.problemSummary,
    fixSummary: finding.fixSummary ?? derived.fixSummary,
    observedCode: finding.observedCode ?? derived.observedCode ?? observedFallback,
    problemHighlights: finding.problemHighlights ?? derived.problemHighlights,
    fixHighlights: finding.fixHighlights ?? derived.fixHighlights,
  };
}
