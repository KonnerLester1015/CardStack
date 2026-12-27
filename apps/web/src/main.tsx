import { createRoot } from "react-dom/client"
import "./style.css"
import "./base.css"
import "./layout.css"
import "./controls.css"
import { Updates } from "./OfflineView"
import { App } from "./App"
createRoot(document.getElementById("root")!).render(
  <>
    <Updates />
    <App />
  </>,
)
