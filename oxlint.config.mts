import algoan from '@algoan/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [algoan],
  options: { typeAware: true },
});
