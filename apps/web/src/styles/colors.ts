export interface CourseColorToken {
  name: string;
  light: {
    solid: string;
    glass: string;
    border: string;
    text: string;
  };
  dark: {
    solid: string;
    glass: string;
    border: string;
    text: string;
  };
}

/** 8 Apple System Colors calibrated for Liquid Glass Light & Dark readability */
export const APPLE_COURSE_PALETTE: readonly CourseColorToken[] = [
  {
    name: 'blue',
    light: { solid: '#007AFF', glass: 'rgba(0, 122, 255, 0.16)', border: 'rgba(0, 122, 255, 0.45)', text: '#004999' },
    dark: { solid: '#0A84FF', glass: 'rgba(10, 132, 255, 0.28)', border: 'rgba(10, 132, 255, 0.55)', text: '#DBEAFE' },
  },
  {
    name: 'green',
    light: { solid: '#34C759', glass: 'rgba(52, 199, 89, 0.17)', border: 'rgba(52, 199, 89, 0.48)', text: '#14532D' },
    dark: { solid: '#30D158', glass: 'rgba(48, 209, 88, 0.26)', border: 'rgba(48, 209, 88, 0.55)', text: '#DCFCE7' },
  },
  {
    name: 'purple',
    light: { solid: '#AF52DE', glass: 'rgba(175, 82, 222, 0.16)', border: 'rgba(175, 82, 222, 0.46)', text: '#581C87' },
    dark: { solid: '#BF5AF2', glass: 'rgba(191, 90, 242, 0.27)', border: 'rgba(191, 90, 242, 0.55)', text: '#F3E8FF' },
  },
  {
    name: 'orange',
    light: { solid: '#FF9500', glass: 'rgba(255, 149, 0, 0.17)', border: 'rgba(255, 149, 0, 0.48)', text: '#9A3412' },
    dark: { solid: '#FF9F0A', glass: 'rgba(255, 159, 10, 0.27)', border: 'rgba(255, 159, 10, 0.55)', text: '#FEF3C7' },
  },
  {
    name: 'teal',
    light: { solid: '#00A3C4', glass: 'rgba(0, 163, 196, 0.16)', border: 'rgba(0, 163, 196, 0.45)', text: '#155E75' },
    dark: { solid: '#40C8E0', glass: 'rgba(64, 200, 224, 0.25)', border: 'rgba(64, 200, 224, 0.55)', text: '#CFFAFE' },
  },
  {
    name: 'pink',
    light: { solid: '#FF2D55', glass: 'rgba(255, 45, 85, 0.15)', border: 'rgba(255, 45, 85, 0.45)', text: '#9F1239' },
    dark: { solid: '#FF375F', glass: 'rgba(255, 55, 95, 0.26)', border: 'rgba(255, 55, 95, 0.55)', text: '#FFE4E6' },
  },
  {
    name: 'indigo',
    light: { solid: '#5856D6', glass: 'rgba(88, 86, 214, 0.16)', border: 'rgba(88, 86, 214, 0.46)', text: '#312E81' },
    dark: { solid: '#5E5CE6', glass: 'rgba(94, 92, 230, 0.28)', border: 'rgba(94, 92, 230, 0.55)', text: '#E0E7FF' },
  },
  {
    name: 'mint',
    light: { solid: '#00C7BE', glass: 'rgba(0, 199, 190, 0.17)', border: 'rgba(0, 199, 190, 0.46)', text: '#115E59' },
    dark: { solid: '#63E6E2', glass: 'rgba(99, 230, 226, 0.24)', border: 'rgba(99, 230, 226, 0.55)', text: '#CCFBF1' },
  },
];

export function getCourseColor(
  courseCode: string,
  allCodes: string[],
  theme: 'light' | 'dark'
): CourseColorToken['light'] {
  const idx = allCodes.indexOf(courseCode);
  let paletteIdx = idx;
  if (paletteIdx < 0) {
    let hash = 0;
    for (let i = 0; i < courseCode.length; i++) {
      hash = (hash * 31 + courseCode.charCodeAt(i)) | 0;
    }
    paletteIdx = Math.abs(hash);
  }
  const token = APPLE_COURSE_PALETTE[paletteIdx % APPLE_COURSE_PALETTE.length]!;
  return token[theme];
}
