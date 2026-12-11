import { PixiCanvas } from './canvas/PixiCanvas';

export function App() {
  return (
    <main
      style={{
        width: '100%',
        height: '100dvh',
        margin: 0,
        padding: 0,
        overflow: 'hidden',
      }}
    >
      <PixiCanvas />
    </main>
  );
}

export default App;
