/*
  Monaco Editor JBeam Language Provider
  Registers custom Monarch tokenizer, bracket configuration, syntax themes,
  and hover documentation providers for JBeam.
*/

import { registerJBeamHoverProvider } from './hoverProvider.js';
import { registerJBeamRenameProvider } from './renameProvider.js';
import { registerJBeamCompletionProvider } from './completionProvider.js';
import { JBEAM_LANGUAGE_ID } from '../../domain/jbeam/constants.js';

export { JBEAM_LANGUAGE_ID };

let symmetryGetter = () => true;
export function setSymmetryGetter(fn) {
  if (typeof fn === 'function') symmetryGetter = fn;
}

export function registerJBeamLanguage(monaco) {
  if (!monaco) return;

  // Check if already registered
  const existingLanguages = monaco.languages.getLanguages();
  if (existingLanguages.some((l) => l.id === JBEAM_LANGUAGE_ID)) {
    return;
  }

  monaco.languages.register({
    id: JBEAM_LANGUAGE_ID,
    extensions: ['.jbeam'],
    aliases: ['JBeam', 'jbeam'],
    mimetypes: ['application/x-jbeam']
  });

  // Language configuration (brackets, comments, indentation)
  monaco.languages.setLanguageConfiguration(JBEAM_LANGUAGE_ID, {
    comments: {
      lineComment: '//',
      blockComment: ['/*', '*/']
    },
    brackets: [
      ['{', '}'],
      ['[', ']'],
      ['(', ')']
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' }
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' }
    ]
  });

  // Monarch Tokenizer
  monaco.languages.setMonarchTokensProvider(JBEAM_LANGUAGE_ID, {
    defaultToken: 'invalid',
    tokenPostfix: '.jbeam',

    keywords: [
      'information',
      'slotType',
      'slots',
      'slots2',
      'variables',
      'refNodes',
      'nodes',
      'beams',
      'triangles',
      'quads',
      'hydros',
      'torsionbars',
      'flexbodies',
      'props',
      'engine',
      'transmission',
      'materials',
      'controller',
      'soundConfig',
      'glowMap',
      'mainEngine',
      'differential'
    ],

    specialConstants: ['true', 'false', 'null', 'FLT_MAX', 'MINUS_FLT_MAX'],

    beamTypes: [
      '|NORMAL',
      '|HYDRO',
      '|ANISOTROPIC',
      '|BOUNDED',
      '|SUPPORT',
      '|PRESSURED',
      '|LBEAM',
      '|TIRESIDE',
      '|BROKEN'
    ],

    tokenizer: {
      root: [
        // Comments
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],

        // JBeam section identifiers (strings that match keywords or headers)
        [
          /"(nodes|beams|triangles|quads|slots|slots2|variables|refNodes|flexbodies|information|props|hydros)"(?=\s*:)/,
          'keyword.section'
        ],

        // Strings
        [/"([^"\\]|\\.)*$/, 'string.invalid'],
        [/"/, 'string', '@string'],

        // Variables ($var, $=expression)
        [/\$[a-zA-Z0-9_]+/, 'variable.name'],
        [/\$=[^",\]]+/, 'variable.expression'],

        // Beam types
        [/\|[A-Z_]+/, 'type.identifier'],

        // Numbers (float, int, scientific)
        [/[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/, 'number'],

        // Identifiers / Constants
        [
          /[a-zA-Z_]\w*/,
          {
            cases: {
              '@keywords': 'keyword',
              '@specialConstants': 'constant.language',
              '@default': 'identifier'
            }
          }
        ],

        // Delimiters & punctuation
        [/[{}()\[\]]/, '@brackets'],
        [/[:,]/, 'delimiter'],

        // Whitespace
        { include: '@whitespace' }
      ],

      whitespace: [[/[ \t\r\n]+/, 'white']],

      comment: [
        [/[^\/*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/[\/*]/, 'comment']
      ],

      string: [
        [/[^\\"]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop']
      ]
    }
  });

  // Define custom dark theme matching BeamNG.drive design system
  monaco.editor.defineTheme('jbeam-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword.section', foreground: 'FF6600', fontStyle: 'bold' },
      { token: 'keyword', foreground: 'FF8533', fontStyle: 'bold' },
      { token: 'variable.name', foreground: 'FFFFFF', fontStyle: 'bold' },
      { token: 'variable.expression', foreground: 'FFC107' },
      { token: 'type.identifier', foreground: 'FFC107' },
      { token: 'number', foreground: '4CAF50' },
      { token: 'string', foreground: 'E2A053' },
      { token: 'comment', foreground: '737373', fontStyle: 'italic' },
      { token: 'constant.language', foreground: 'FF8533' }
    ],
    colors: {
      'editor.background': '#1A1A1A',
      'editor.foreground': '#FFFFFF',
      'editorLineNumber.foreground': '#737373',
      'editorLineNumber.activeForeground': '#0099FF',
      'editorCursor.foreground': '#0099FF',
      'editor.lineHighlightBackground': '#262626',
      'editor.selectionBackground': '#0099FF40',
      'editor.selectionHighlightBackground': '#33ADFF26',
      'editorBracketMatch.background': '#0099FF22',
      'editorBracketMatch.border': '#0099FF'
    }
  });

  // Register Monaco Hover Provider for BeamNG parameter documentation & breadcrumbs
  registerJBeamHoverProvider(monaco);

  // Register Monaco Rename Provider (F2 / Rename Symbol) for cascading node renames
  registerJBeamRenameProvider(monaco, () => symmetryGetter());

  // Register Monaco Completion Provider for node IDs, $variables, beamTypes, and JBeam properties
  registerJBeamCompletionProvider(monaco);
}

export default {
  JBEAM_LANGUAGE_ID,
  registerJBeamLanguage
};
