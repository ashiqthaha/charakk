import {createRoot} from 'react-dom/client';
import Lab from '../app/practice';
import {PublicLeaderboard} from '../app/profiles';
const mount=document.getElementById('root')!;
// Never restore an earlier permission decision from the back-forward cache.
window.addEventListener('pageshow',event=>{if(event.persisted&&mount.dataset.historicalChart==='1')location.reload();});
createRoot(mount).render(mount.dataset.view==='leaderboard'?<PublicLeaderboard/>:<Lab local historicalLabel={mount.dataset.historicalLabel} historicalExercise={mount.dataset.historicalExercise==='1'} history={mount.dataset.history==='1'} iex={mount.dataset.iex==='1'} historicalChart={mount.dataset.historicalChart==='1'} signed={mount.dataset.signed==='1'} signIn="/login"/>);
