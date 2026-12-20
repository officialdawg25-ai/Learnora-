// Development-only harness: mounts ChemLab without Supabase auth so the 3D lab
// can be exercised in a browser and in Playwright. Not part of the production build.
import { createRoot } from 'react-dom/client';
import '../../../src/styles.css';
import ChemLabWorkspace from '../../../src/chemlab/ui/ChemLabWorkspace';
createRoot(document.getElementById('root')!).render(<ChemLabWorkspace userId="harness" />);
