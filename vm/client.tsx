import {createRoot} from 'react-dom/client';
import Lab from '../app/practice';
const mount=document.getElementById('root')!;
createRoot(mount).render(<Lab local signed={mount.dataset.signed==='1'} signIn="/login"/>);
