import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { ear } from './asr/client.ts'
import { keepOffline } from './offline/offline.ts'
import { settings } from './store/settings.ts'
import './styles/base.css'

createRoot(document.getElementById('root')!).render(<App />)

// 下过模型的设备，一打开就先装好，进练习不用等
if ('caches' in window) {
  void caches.keys().then((k) => { if (k.includes('transformers-cache')) ear.load(settings().size) }).catch(() => {})
}
void keepOffline()
