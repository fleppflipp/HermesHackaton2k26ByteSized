import { registerRootComponent } from "expo";

import App from "./App";
// Defines the background location task at bundle load, before any component renders.
import "./src/sync/backgroundLocation";

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
