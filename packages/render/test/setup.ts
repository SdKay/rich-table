import { parse, stringify } from 'yaml';
// Installed through the package, as a user of it does, so the slot is the one the package's `parseTable` reads.
import { setYamlAdapter } from '@sdkxyx/rich-table-core/internal';

setYamlAdapter({
	parse: (source): unknown => parse(source, { schema: 'core' }),
	stringify: (value) => stringify(value, { lineWidth: 0 }),
});
