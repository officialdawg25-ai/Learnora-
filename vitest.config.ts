import { defineConfig } from 'vitest/config';

// Vitest runs the ChemLab engine and learning tests. The repository's other
// unit tests (tests/unit) stay on node:test and run separately.
export default defineConfig({ test: { include: ['src/chemlab/**/*.test.ts', 'src/physicslab/**/*.test.ts', 'src/science/**/*.test.ts', 'src/science/**/*.test.ts', 'src/lib/**/*.test.ts'], environment: 'node' } });
