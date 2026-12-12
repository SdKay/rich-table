import { parse, stringify } from 'yaml';
import { setYamlAdapter } from '../src/yamlAdapter';

// The reader the package gives a user (`@sdkxyx/rich-table-core/yaml`): the `core` schema, so a date stays text.
setYamlAdapter({
	parse: (source): unknown => parse(source, { schema: 'core' }),
	stringify: (value) => stringify(value, { lineWidth: 0 }),
});
