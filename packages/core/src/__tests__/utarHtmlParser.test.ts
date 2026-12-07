import { describe, expect, it } from 'vitest';
import { parseUtarHtml, parseUtarHtmlPages } from '../parsers/utarHtmlParser.js';

const SAMPLE_UNITREG_HTML = `
<div id="overviewSector">
  <table>
    <tbody>
      <tr>
        <th>No</th><th>Type</th><th>Group</th><th>Class Mode</th><th>Class Size</th>
        <th>Day</th><th>Time</th><th>Hour</th><th>Week</th><th>Room</th><th>Remark</th>
      </tr>
      <tr>
        <td colspan="11">UCCD2044 - OBJECT-ORIENTED PROGRAMMING [4.00]</td>
      </tr>
      <tr id="row1">
        <td>101</td><td>L</td><td>1</td><td>F2F</td><td>120</td>
        <td>Mon</td><td>10:00 AM - 12:00 PM</td><td>2.0</td><td>1-14</td><td>KB207</td><td></td>
      </tr>
      <tr id="subRow1">
        <td>Wed</td><td>08:00 AM - 09:00 AM</td><td>1.0</td><td>1-14</td><td>KB207</td><td>Part 2</td>
      </tr>
      <tr id="row2">
        <td>102</td><td>P</td><td>1</td><td>OTL</td><td>25</td>
        <td>Tue</td><td>02:00 PM - 04:00 PM</td><td>2.0</td><td>1,3,5,7,9,11,13</td><td>MS Teams</td><td></td>
      </tr>
    </tbody>
  </table>
</div>
`;

const SAMPLE_FGO_PAGE_2 = `
<table><tr><td>Noise table</td></tr></table>
<table>
  <tr>
    <td>No</td><td>Type</td><td>Group</td><td>Mode</td><td>Size</td><td>Day</td><td>Time</td><td>Hr</td><td>Week</td><td>Room</td>
  </tr>
  <tr>
    <td><font>UECS2053 - DATA STRUCTURES &amp; ALGORITHMS [3.00]</font></td>
  </tr>
  <tr>
    <td>201</td><td>L</td><td>1</td><td>Hybrid</td><td>80</td>
    <td>Thu</td><td>01:00 PM - 03:00 PM</td><td>2.0</td><td>1-7</td><td>KB209</td>
  </tr>
</table>
`;

describe('UTAR HTML parser', () => {
  it('parses UnitReg #overviewSector HTML and merges subRow meetings into a single SlotOption', () => {
    const res = parseUtarHtml(SAMPLE_UNITREG_HTML);
    expect(res.warnings).toHaveLength(0);
    expect(res.courses).toHaveLength(1);

    const course = res.courses[0]!;
    expect(course.code).toBe('UCCD2044');
    expect(course.creditHours).toBe(4);
    expect(course.components).toHaveLength(2); // L and P

    const lec = course.components.find((c) => c.type === 'L')!;
    expect(lec.options).toHaveLength(1);
    expect(lec.options[0]!.meetings).toHaveLength(2);
    expect(lec.options[0]!.meetings[0]!.day).toBe(0); // Mon
    expect(lec.options[0]!.meetings[1]!.day).toBe(2); // Wed

    const prac = course.components.find((c) => c.type === 'P')!;
    expect(prac.options[0]!.mode).toBe('online');
    expect(prac.options[0]!.meetings[0]!.weekMask).toBe(0x1555);
  });

  it('merges multi-page UnitReg and FGO HTML tables without fragile table indices', () => {
    const res = parseUtarHtmlPages([SAMPLE_UNITREG_HTML, SAMPLE_FGO_PAGE_2]);
    expect(res.courses).toHaveLength(2);
    const ds = res.courses.find((c) => c.code === 'UECS2053')!;
    expect(ds.name).toBe('DATA STRUCTURES & ALGORITHMS');
    expect(ds.components[0]!.options[0]!.mode).toBe('hybrid');
    expect(ds.components[0]!.options[0]!.meetings[0]!.weekMask).toBe(0x007f);
  });

  it('does not truncate subjects after UTAR nested "Additional Information *Subject to Change" tables', () => {
    const htmlWithNestedTable = `
      <div id="overviewSector">
        <table class="normal">
          <tbody>
            <tr>
              <th>No</th><th>Type</th><th>Group</th><th>Class Mode</th><th>Class Size</th>
              <th>Day</th><th>Time</th><th>Hour</th><th>Week</th><th>Room</th><th>Remark</th>
            </tr>
            <tr><td colspan="11">UALJ2013 - INTRODUCTION TO JAPANESE [3.00]
              <br><font color="red">Additional Information </font><font color="red"><i><small>*Subject to Change</small></i></font>
              <table class="normal"><tbody>
                <tr><th>No.</th><th>Brief Description</th><th>Approx. Cost</th></tr>
                <tr><td>1.</td><td>Book (optional)</td><td>70-80</td></tr>
              </tbody></table><br>
            </td></tr>
            <tr>
              <td>16</td><td>L</td><td>1</td><td>Physical</td><td>30</td>
              <td>Mon</td><td>10:00 AM - 12:00 PM</td><td>2.0</td><td>1-14</td><td>KB207</td><td></td>
            </tr>
            <tr><td colspan="11">UBFB3743 - FINANCIAL MARKETS AND INSTITUTIONS [3.00]</td></tr>
            <tr>
              <td>66</td><td>L</td><td>1</td><td>Physical</td><td>40</td>
              <td>Tue</td><td>02:00 PM - 04:00 PM</td><td>2.0</td><td>1-14</td><td>KB209</td><td></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
    const res = parseUtarHtml(htmlWithNestedTable);
    expect(res.courses.map((c) => c.code)).toEqual(['UALJ2013', 'UBFB3743']);
    expect(res.courses[0]!.name).toBe('INTRODUCTION TO JAPANESE');
    expect(res.courses[0]!.creditHours).toBe(3);
    expect(res.courses[1]!.components[0]!.options[0]!.slotNumber).toBe('66');
  });
});
