'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const calendarFile=require('../calendar.js');

test('한국 시각과 날짜 경계, 캘린더 특수문자와 긴 한글 줄',()=>{
  const title='우리;모임,서울\\역\r\nATTENDEE:fake';
  const description=('가을 소풍 🌿').repeat(40);
  const file=calendarFile({title,date:'2027-01-01',minute:30,location:'서울역',description});
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  assert.ok(file.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  const rows=file.replaceAll('\r\n ','').split('\r\n');
  assert.ok(rows.includes('DTSTART:20261231T153000Z'));
  assert.ok(rows.includes('SUMMARY:우리\\;모임\\,서울\\\\역\\nATTENDEE:fake'));
  assert.ok(rows.includes('DESCRIPTION:'+description));
  assert.equal(rows.some(v=>v.startsWith('ATTENDEE:')),false);
});
