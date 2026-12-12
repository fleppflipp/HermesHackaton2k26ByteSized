// Background tasks must be defined at bundle load, before Expo Router renders anything,
// so Android can run the location task while the app is closed.
import "./src/sync/backgroundLocation";
import "expo-router/entry";
