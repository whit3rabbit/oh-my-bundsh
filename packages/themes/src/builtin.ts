/** The themes that come with bundsh. Palettes of others are under the MIT license, see THIRD-PARTY-NOTICES.md. */
import { readFileSync } from 'node:fs'
import { FORMAT, readTheme, type Theme } from './format.ts'

const lake = {
  picture: `data:image/webp;base64,${readFileSync(new URL('../backgrounds/ink-lake.webp', import.meta.url), 'base64')}`,
  overlay: 'lake', sidebar: 'page', strength: 1,
} as const

const themes: Omit<Theme, 'format' | 'version'>[] = [
  {
    id: 'bundsh', name: 'BunDSH', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#fbf7f0', surface: '#fffdf9', sidebar: '#f4ede1', text: '#2b2118', muted: '#6b5b4c', accent: '#a8481f', focus: '#a8481f' },
      dark: { bg: '#1b1612', surface: '#251e19', sidebar: '#15110e', text: '#f3e9dd', muted: '#b9a896', accent: '#f0a36f', focus: '#f0a36f' },
    },
  },
  {
    id: 'ink', name: 'Ink', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f6f8fb', surface: '#ffffff', sidebar: '#ebeff6', text: '#16202e', muted: '#516074', accent: '#2456b8' },
      dark: { bg: '#0d131c', surface: '#151d29', sidebar: '#090e15', text: '#e4ebf5', muted: '#98a7bc', accent: '#83b0ff' },
    },
  },
  {
    id: 'ink-lake', name: 'Ink Lake', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f8eedc', surface: '#fff9ed', 'surface-solid': '#fffaf0', sidebar: '#e8dac4', text: '#191714', muted: '#494137', border: '#c6b69f', accent: '#80451f', success: '#42624c', warning: '#885411', danger: '#a03525' },
      dark: { bg: '#181715', surface: '#24221e', 'surface-solid': '#302c26', sidebar: '#131310', text: '#fff4df', muted: '#dfcdb4', border: '#514b40', accent: '#efbd83', success: '#adc1a4', warning: '#eac16e', danger: '#fb9982' },
    },
    background: { light: lake, dark: lake },
  },
  {
    id: 'high-contrast', name: 'High contrast', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#ffffff', surface: '#ffffff', sidebar: '#f2f2f2', text: '#000000', muted: '#333333', border: '#000000', accent: '#0037a6', success: '#005c1f', warning: '#6b3f00', danger: '#a30000' },
      dark: { bg: '#000000', surface: '#000000', sidebar: '#0d0d0d', text: '#ffffff', muted: '#d6d6d6', border: '#ffffff', accent: '#ffe14d', success: '#6dff94', warning: '#ffc44d', danger: '#ff9b94' },
    },
  },
  {
    id: 'catppuccin', name: 'Catppuccin', author: 'Catppuccin', license: 'MIT',
    colors: {
      light: { bg: '#eff1f5', surface: '#ffffff', sidebar: '#e6e9ef', text: '#4c4f69', muted: '#5c5f77', border: '#bcc0cc', accent: '#8839ef', success: '#40a02b', warning: '#df8e1d', danger: '#d20f39', 'code-bg': '#e6e9ef' },
      dark: { bg: '#1e1e2e', surface: '#313244', sidebar: '#181825', text: '#cdd6f4', muted: '#a6adc8', border: '#45475a', accent: '#cba6f7', success: '#a6e3a1', warning: '#f9e2af', danger: '#f38ba8', 'code-bg': '#181825' },
    },
    syntax: {
      light: { constant: '#fe640b', string: '#40a02b', comment: '#7c7f93', keyword: '#8839ef', parameter: '#e64553', function: '#1e66f5', 'string-expression': '#40a02b', punctuation: '#7c7f93', link: '#1e66f5' },
      dark: { constant: '#fab387', string: '#a6e3a1', comment: '#9399b2', keyword: '#cba6f7', parameter: '#eba0ac', function: '#89b4fa', 'string-expression': '#a6e3a1', punctuation: '#9399b2', link: '#89b4fa' },
    },
  },
  {
    id: 'rose-pine', name: 'Rosé Pine', author: 'Rosé Pine', license: 'MIT',
    colors: {
      light: { bg: '#faf4ed', surface: '#fffaf3', sidebar: '#f2e9e1', text: '#464261', muted: '#6b6786', accent: '#286983', success: '#286983', warning: '#ea9d34', danger: '#b4637a' },
      dark: { bg: '#191724', surface: '#1f1d2e', 'surface-solid': '#26233a', sidebar: '#16141f', text: '#e0def4', muted: '#908caa', accent: '#ebbcba', success: '#9ccfd8', warning: '#f6c177', danger: '#eb6f92' },
    },
    syntax: {
      light: { constant: '#d7827e', string: '#ea9d34', comment: '#797593', keyword: '#286983', parameter: '#907aa9', function: '#d7827e', 'string-expression': '#ea9d34', punctuation: '#797593', link: '#907aa9' },
      dark: { constant: '#ebbcba', string: '#f6c177', comment: '#908caa', keyword: '#3e8fb0', parameter: '#c4a7e7', function: '#ebbcba', 'string-expression': '#f6c177', punctuation: '#908caa', link: '#c4a7e7' },
    },
  },
  {
    id: 'nord', name: 'Nord', author: 'Sven Greb', license: 'MIT',
    colors: {
      light: { bg: '#eceff4', surface: '#ffffff', sidebar: '#e5e9f0', text: '#2e3440', muted: '#4c566a', border: '#d8dee9', accent: '#3b6186', success: '#4f7038', warning: '#8a6414', danger: '#a5424c' },
      dark: { bg: '#2e3440', surface: '#3b4252', sidebar: '#292e39', text: '#eceff4', muted: '#d8dee9', border: '#4c566a', accent: '#88c0d0', success: '#a3be8c', warning: '#ebcb8b', danger: '#e0868f' },
    },
    syntax: { dark: { constant: '#b48ead', string: '#a3be8c', comment: '#9aa5ba', keyword: '#81a1c1', parameter: '#d8dee9', function: '#88c0d0', 'string-expression': '#ebcb8b', punctuation: '#eceff4', link: '#88c0d0' } },
  },
  {
    id: 'gruvbox', name: 'Gruvbox', author: 'Pavel Pertsev', license: 'MIT',
    colors: {
      light: { bg: '#fbf1c7', surface: '#f9f5d7', sidebar: '#ebdbb2', text: '#3c3836', muted: '#665c54', border: '#d5c4a1', accent: '#af3a03', success: '#79740e', warning: '#b57614', danger: '#9d0006' },
      dark: { bg: '#282828', surface: '#32302f', 'surface-solid': '#3c3836', sidebar: '#1d2021', text: '#ebdbb2', muted: '#bdae93', border: '#504945', accent: '#fe8019', success: '#b8bb26', warning: '#fabd2f', danger: '#fb4934' },
    },
    syntax: {
      light: { constant: '#8f3f71', string: '#79740e', comment: '#7c6f64', keyword: '#9d0006', parameter: '#076678', function: '#427b58', 'string-expression': '#79740e', punctuation: '#665c54', link: '#076678' },
      dark: { constant: '#d3869b', string: '#b8bb26', comment: '#a89984', keyword: '#fb4934', parameter: '#83a598', function: '#8ec07c', 'string-expression': '#b8bb26', punctuation: '#bdae93', link: '#83a598' },
    },
  },
  {
    id: 'solarized', name: 'Solarized', author: 'Ethan Schoonover', license: 'MIT',
    colors: {
      // The text is one step darker, or lighter, than Solarized has it, which is too faint for long reading.
      light: { bg: '#fdf6e3', surface: '#fffbf0', sidebar: '#eee8d5', text: '#3f545b', muted: '#586e75', accent: '#1f6fa8', success: '#859900', warning: '#b58900', danger: '#dc322f' },
      dark: { bg: '#002b36', surface: '#073642', sidebar: '#00242d', text: '#d3dcdc', muted: '#a3b1b1', accent: '#4aa8e8', success: '#a3b51f', warning: '#d0a215', danger: '#f0625f' },
    },
    syntax: {
      light: { constant: '#2aa198', string: '#2aa198', comment: '#768c8c', keyword: '#859900', parameter: '#268bd2', function: '#268bd2', 'string-expression': '#2aa198', punctuation: '#657b83', link: '#6c71c4' },
      dark: { constant: '#2aa198', string: '#2aa198', comment: '#839496', keyword: '#859900', parameter: '#268bd2', function: '#268bd2', 'string-expression': '#2aa198', punctuation: '#93a1a1', link: '#6c71c4' },
    },
  },
  {
    id: 'dracula', name: 'Dracula', author: 'Dracula Theme', license: 'MIT',
    colors: {
      // The light mode is Dracula's own Alucard. In the dark one, `muted` and `danger` are lighter than Dracula's comments and red, which are too faint for text.
      light: { bg: '#fffbeb', surface: '#ffffff', sidebar: '#f5f0dc', text: '#1f1f1f', muted: '#6c664b', border: '#cfcfde', accent: '#644ac9', success: '#14710a', warning: '#846e15', danger: '#cb3a2a' },
      dark: { bg: '#282a36', surface: '#343746', sidebar: '#21222c', text: '#f8f8f2', muted: '#b6bdd8', border: '#44475a', accent: '#bd93f9', success: '#50fa7b', warning: '#f1fa8c', danger: '#ff7979' },
    },
    syntax: {
      light: { constant: '#644ac9', string: '#846e15', comment: '#6c664b', keyword: '#a3144d', parameter: '#a34d14', function: '#14710a', 'string-expression': '#846e15', punctuation: '#1f1f1f', link: '#036a96' },
      dark: { constant: '#bd93f9', string: '#f1fa8c', comment: '#6272a4', keyword: '#ff79c6', parameter: '#ffb86c', function: '#50fa7b', 'string-expression': '#f1fa8c', punctuation: '#f8f8f2', link: '#8be9fd' },
    },
  },
  {
    id: 'tokyo-night', name: 'Tokyo Night', author: 'Enkia', license: 'MIT',
    colors: {
      light: { bg: '#e6e7ed', surface: '#f3f4f8', sidebar: '#d6d8df', text: '#343b59', muted: '#565b70', border: '#c4c6d0', accent: '#2959aa', success: '#33635c', warning: '#8f5e15', danger: '#8c4351' },
      dark: { bg: '#1a1b26', surface: '#24283b', sidebar: '#16161e', text: '#c0caf5', muted: '#9aa5ce', border: '#363b54', accent: '#7aa2f7', success: '#73daca', warning: '#e0af68', danger: '#f7768e' },
    },
    syntax: {
      light: { constant: '#965027', string: '#385f0d', comment: '#888b94', keyword: '#65359d', parameter: '#8f5e15', function: '#2959aa', 'string-expression': '#385f0d', punctuation: '#006c86', link: '#33635c' },
      dark: { constant: '#ff9e64', string: '#9ece6a', comment: '#51597d', keyword: '#bb9af7', parameter: '#e0af68', function: '#7aa2f7', 'string-expression': '#9ece6a', punctuation: '#89ddff', link: '#73daca' },
    },
  },
  {
    id: 'one', name: 'One', author: 'GitHub', license: 'MIT',
    colors: {
      // Text and signals have more contrast than in Atom, where they are only for code.
      light: { bg: '#fafafa', surface: '#ffffff', sidebar: '#f0f0f1', text: '#383a42', muted: '#5f616b', border: '#dbdbdc', accent: '#2f66d8', success: '#40813f', warning: '#986801', danger: '#ca1243' },
      dark: { bg: '#282c34', surface: '#31363f', sidebar: '#21252b', text: '#d7dae0', muted: '#a3aab8', border: '#3e4451', accent: '#61afef', success: '#98c379', warning: '#e5c07b', danger: '#e8828a' },
    },
    syntax: {
      light: { constant: '#b76b01', string: '#50a14f', comment: '#a0a1a7', keyword: '#a626a4', parameter: '#383a42', function: '#4078f2', 'string-expression': '#50a14f', punctuation: '#383a42', link: '#e45649' },
      dark: { constant: '#d19a66', string: '#98c379', comment: '#5c6370', keyword: '#c678dd', parameter: '#abb2bf', function: '#61afef', 'string-expression': '#98c379', punctuation: '#abb2bf', link: '#e06c75' },
    },
  },
  {
    id: 'everforest', name: 'Everforest', author: 'sainnhe', license: 'MIT',
    colors: {
      // The text is a little stronger than Everforest has it, and the light mode's green, yellow and red are darker, for long reading.
      light: { bg: '#fdf6e3', surface: '#fffbef', sidebar: '#efebd4', text: '#4a575e', muted: '#5f6d67', border: '#e0dcc7', accent: '#5b6e00', success: '#5b7a00', warning: '#a06b00', danger: '#c83f3c' },
      dark: { bg: '#2d353b', surface: '#343f44', sidebar: '#232a2e', text: '#ddd2b8', muted: '#b6c0b4', border: '#475258', accent: '#a7c080', success: '#83c092', warning: '#dbbc7f', danger: '#e67e80' },
    },
    syntax: {
      light: { constant: '#df69ba', string: '#35a77c', comment: '#939f91', keyword: '#f85552', parameter: '#5c6a72', function: '#8da101', 'string-expression': '#8da101', punctuation: '#829181', link: '#3a94c5' },
      dark: { constant: '#d699b6', string: '#83c092', comment: '#859289', keyword: '#e67e80', parameter: '#d3c6aa', function: '#a7c080', 'string-expression': '#a7c080', punctuation: '#9da9a0', link: '#7fbbb3' },
    },
  },
  {
    id: 'sakura', name: 'Sakura', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#fff7f9', surface: '#ffffff', sidebar: '#fdebf0', text: '#3b2029', muted: '#7a5562', accent: '#b8336a' },
      dark: { bg: '#1f161a', surface: '#2a1e24', sidebar: '#181114', text: '#f7e6ec', muted: '#c3a3af', accent: '#f59ab8' },
    },
  },
  {
    id: 'matcha', name: 'Matcha', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f6f8f0', surface: '#fdfefa', sidebar: '#eaf0df', text: '#24301f', muted: '#56654c', accent: '#3f7030' },
      dark: { bg: '#141a13', surface: '#1d251b', sidebar: '#0f140e', text: '#e5eedd', muted: '#a5b59a', accent: '#9fce7f' },
    },
  },
  {
    id: 'lagoon', name: 'Lagoon', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f2fafb', surface: '#ffffff', sidebar: '#e2f1f3', text: '#0f2b30', muted: '#46646a', accent: '#0b6e7d' },
      dark: { bg: '#08191d', surface: '#0f252a', sidebar: '#051215', text: '#dff3f5', muted: '#92b5ba', accent: '#4fd1d9' },
    },
  },
  {
    id: 'cinnabar', name: 'Cinnabar', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#fbfaf9', surface: '#ffffff', sidebar: '#f1efed', text: '#231f1e', muted: '#645c59', accent: '#b3261e' },
      dark: { bg: '#161414', surface: '#201d1d', sidebar: '#100e0e', text: '#f1ecea', muted: '#b3a9a6', accent: '#ff8a7a' },
    },
  },
  {
    id: 'paper', name: 'Paper', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f4ecd8', surface: '#fbf5e6', sidebar: '#eadfc6', text: '#33291c', muted: '#66583f', accent: '#7a4a12' },
      dark: { bg: '#211d17', surface: '#2b261e', sidebar: '#191611', text: '#e9dfca', muted: '#b5a88e', accent: '#d9b06a' },
    },
  },
  {
    id: 'neon', name: 'Neon', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f7f5ff', surface: '#ffffff', sidebar: '#ece8fd', text: '#1c1633', muted: '#5a5278', accent: '#b0128f', focus: '#00728a' },
      dark: { bg: '#0b0a16', surface: '#151327', sidebar: '#07060f', text: '#ece9ff', muted: '#a59fcb', accent: '#ff5fd2', focus: '#2ee6f6' },
    },
  },
  {
    id: 'phosphor', name: 'Phosphor', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f1f6ee', surface: '#fafdf8', sidebar: '#e4ecdf', text: '#12301a', muted: '#47634d', accent: '#0f6b2f' },
      dark: { bg: '#050a06', surface: '#0b140d', sidebar: '#030604', text: '#b8f5c4', muted: '#7fb98c', accent: '#4dff7c' },
    },
  },
  {
    id: 'midnight', name: 'Midnight', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#ffffff', surface: '#ffffff', sidebar: '#f5f5f7', text: '#1c1c1f', muted: '#5d5d66', accent: '#4b4bc4' },
      dark: { bg: '#000000', surface: '#0e0e11', sidebar: '#000000', text: '#e4e4ea', muted: '#9d9daa', accent: '#a5a5ff' },
    },
  },
]

export const BUILTIN: readonly Theme[] = themes.map(theme => readTheme({ format: FORMAT, version: '1.0.0', ...theme }))
