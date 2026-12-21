/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment:
        'This dependency is part of a circular relationship. Revise the module boundaries to break the cycle.',
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: 'no-orphans',
      severity: 'info',
      comment:
        'This is an orphan module that is not imported anywhere. Either use it, remove it, or add an explicit entry-point exception.',
      from: {
        orphan: true,
        pathNot: [
          '\\.d\\.ts$',
          '(^|/)package\\.json$',
          '(^|/)tsconfig(\\.base)?\\.json$',
          '(^|/)eslint\\.config\\.js$',
          '(^|/)eslint\\.sonar\\.config\\.js$',
          '(^|/)eslint\\.security\\.config\\.js$',
          '(^|/)(vitest|vite)\\.config\\.(js|mjs|cjs|ts)$',
          '(^|/)\\.(prettierrc|dependency-cruiser)\\.(js|mjs|cjs)$',
          '^packages/[^/]+/src/(index|node)\\.ts$',
          '^apps/web/src/main\\.ts$',
          '^samples/server\\.mjs$',
          '\\.(spec|test)\\.(js|mjs|cjs|ts)$',
        ],
      },
      to: {},
    },
    {
      name: 'no-deprecated-core',
      severity: 'warn',
      comment: 'A module depends on a deprecated Node.js core module.',
      from: {},
      to: {
        dependencyTypes: ['core'],
        path: [
          '^v8/tools/codemap$',
          '^v8/tools/consarray$',
          '^v8/tools/csvparser$',
          '^v8/tools/logreader$',
          '^v8/tools/profile_view$',
          '^v8/tools/profile$',
          '^v8/tools/SourceMap$',
          '^v8/tools/splaytree$',
          '^v8/tools/tickprocessor-driver$',
          '^v8/tools/tickprocessor$',
          '^node-inspect/lib/_inspect$',
          '^node-inspect/lib/internal/inspect_client$',
          '^node-inspect/lib/internal/inspect_repl$',
          '^async_hooks$',
          '^punycode$',
          '^domain$',
          '^constants$',
          '^sys$',
          '^_linklist',
          '^_stream_wrap',
        ],
      },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'This module depends on a module that cannot be resolved.',
      from: {},
      to: {
        couldNotResolve: true,
      },
    },
    {
      name: 'not-to-test',
      severity: 'error',
      comment: 'Production code must not import test modules.',
      from: {
        pathNot: '\\.(spec|test)\\.(js|mjs|cjs|ts)$',
      },
      to: {
        path: '\\.(spec|test)\\.(js|mjs|cjs|ts)$',
      },
    },
    {
      name: 'parsers-isolation',
      severity: 'error',
      comment: '@good-form/parsers is the base layer and must not import diagnostics, cli, or web.',
      from: { path: '^packages/parsers/' },
      to: { path: '^(packages/(diagnostics|cli)|apps/web)/' },
    },
    {
      name: 'diagnostics-isolation',
      severity: 'error',
      comment: '@good-form/diagnostics must not import cli or web.',
      from: { path: '^packages/diagnostics/' },
      to: { path: '^(packages/cli|apps/web)/' },
    },
    {
      name: 'cli-web-isolation',
      severity: 'error',
      comment: '@good-form/cli and @good-form/web must not depend on each other.',
      from: { path: '^packages/cli/' },
      to: { path: '^apps/web/' },
    },
    {
      name: 'web-cli-isolation',
      severity: 'error',
      comment: '@good-form/web must not depend on @good-form/cli.',
      from: { path: '^apps/web/' },
      to: { path: '^packages/cli/' },
    },
    {
      name: 'no-node-in-browser-code',
      severity: 'error',
      comment:
        'Browser-targeted packages (apps/web, packages/diagnostics, and browser parsers) must not import Node.js core modules.',
      from: {
        path: '^(apps/web/src|packages/diagnostics/src|packages/parsers/src)/',
        pathNot: '^packages/parsers/src/node\\.ts$',
      },
      to: {
        dependencyTypes: ['core'],
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.base.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
    reporterOptions: {
      dot: {
        collapsePattern: 'node_modules/[^/]+',
      },
      archi: {
        collapsePattern: '^(packages|apps|samples)/[^/]+',
      },
    },
  },
};
