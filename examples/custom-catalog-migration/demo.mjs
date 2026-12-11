import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Catalog} from '@a2ui/web_core/v0_9';
import {basicCatalog} from '@a2ui/web_core/v0_9/basic_catalog';
import {compareTrustedCatalogCapture} from '../../src/trusted-catalog-capture.mjs';

const catalogId = 'https://example.invalid/a2ui/migration-demo/v0_9';
const surfaceId = 'example-private-surface';

function makeCatalog(id) {
  return new Catalog(id, '0.9', [
    ...basicCatalog.components.values(),
    {...basicCatalog.components.get('Text'), name: 'ExampleText'},
  ], [...basicCatalog.functions.values()], basicCatalog.themeSchema);
}

// A small synthetic JSONL capture. Replace these bytes with your own saved
// capture only after supplying both trusted, application-owned catalog sets.
function captureBytes() {
  const messages = [
    {version:'v0.9', createSurface:{surfaceId, catalogId}},
    {version:'v0.9', updateDataModel:{surfaceId, path:'/', value:{label:'example-private-value'}}},
    {version:'v0.9', updateComponents:{surfaceId, components:[
      {id:'root', component:'ExampleText', text:{path:'/label'}},
    ]}},
    {version:'v0.9', createSurface:{surfaceId:'basic-control', catalogId:'__BASIC_CATALOG__'}},
  ];
  return Buffer.from(messages.map(message => JSON.stringify(message)).join('\n') + '\n');
}

export function runDemo(args, {
  write = line => console.log(line),
  writeError = line => console.error(line),
} = {}) {
  const simulate = args.length === 1 && args[0] === '--simulate-missing-registration';
  if (args.length && !simulate) {
    writeError('Usage: node examples/custom-catalog-migration/demo.mjs [--simulate-missing-registration]');
    return 2;
  }
  try {
    const review = compareTrustedCatalogCapture(captureBytes(), {
      beforeCatalogs: [makeCatalog(catalogId)],
      // A replacement registration ID no longer satisfies the saved capture.
      afterCatalogs: [makeCatalog(simulate ? catalogId + '/replacement' : catalogId)],
      verifyChunks: true,
    });
    write(JSON.stringify(review, null, 2));
    return review.verdict === 'observed-match-clean' ? 0 : 1;
  } catch {
    writeError('Custom catalog migration demo failed.');
    return 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  process.exitCode = runDemo(process.argv.slice(2));
