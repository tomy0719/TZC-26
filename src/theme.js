export const THEMES = {
  aurora: {
    bgDeep: '#02070f', bgMid: '#04121f', bgHorizon: '#0e2c42', ground: '#03101c',
    skyAccent: '#2f8fb4',
    aurora: ['#34e0a4', '#2f9dff', '#8a5cff', '#3fe8cf'],
    body: ['#9df3ff', '#eafbff', '#a7d2ff', '#8ff2d8', '#ffffff', '#c7e6ff', '#bfe0ff'],
    accent: '#7ff0d4', warm: '#ffd28a', star: '#ffd76a',
    ribbon: ['#7ff0d4', '#eafcff', '#ffaae1', '#aad6ff'],
    heart: ['#66f0ff', '#b48cff', '#ff7ad9'],
    fire: ['#9ff5ff', '#ffe7a8', '#b9a2ff', '#ff9fd8', '#ffffff', '#7ff0d4'],
    ornament: ['#ffe2a8', '#9ff0ff', '#ffc0e0', '#e9fbff', '#c9b0ff'],
    forest: '#041524', forestFar: '#082238',
    text: '#eef8ff', snow: '#e6f4ff', groundSpark: '#bfe6ff', groundGlow: '#8fd8ff'
  },
  galaxy: {
    bgDeep: '#0a0410', bgMid: '#140821', bgHorizon: '#3a1740', ground: '#120617',
    skyAccent: '#a04a8a',
    aurora: ['#ff8cc8', '#b478ff', '#ffbe96', '#ffb0cf'],
    body: ['#ffc3dd', '#fff1f7', '#ff9ec8', '#e3b6ff', '#ffe0c2', '#f7d4ff', '#ffd6e6'],
    accent: '#ffb0cf', warm: '#ffe0bd', star: '#ffe3a3',
    ribbon: ['#ffb0cf', '#fff1f7', '#d4b8ff', '#ffe0bd'],
    heart: ['#ff8fc8', '#c58bff', '#ffd0e8'],
    fire: ['#ffb0cf', '#ffe0bd', '#d4b8ff', '#ffffff', '#ff9ec8', '#ffd98a'],
    ornament: ['#fff1f7', '#ffd3e2', '#e3c2ff', '#ffe6c7', '#ffb0cf'],
    forest: '#180a26', forestFar: '#241238',
    text: '#fff3f8', snow: '#fff0f6', groundSpark: '#ffd9ea', groundGlow: '#ff9ec8'
  }
};

export const themeState = { name: 'aurora', theme: THEMES.aurora };

export function setThemeName(name) {
  themeState.name = THEMES[name] ? name : 'aurora';
  themeState.theme = THEMES[themeState.name];
}
