// The version numbers people see, for the footer of every page and the list of versions.
window.lifeVersions = (() => {
// versions.txt: running number | date | name | description, newest first here
const read = text => text.split('\n').map(line => line.split(' | ')).filter(row => /^\d+$/.test(row[0]) && row.length === 4)
  .map(([number, day, name, about]) => ({ number: Number(number), day, name, about })).sort((a, b) => b.number - a.number);
// What people see instead of the running number: version.year.month.day.number of that day, such as 1.01.01.23.15.
// Year, month and day count from the day of the first version, so its own day is 1.01.01.01.
const mainVersion = 1;
function versionCodes(versions) {
  const [firstYear, firstMonth, firstDay] = versions.at(-1).day.split('-').map(Number), two = n => String(n).padStart(2, '0'), codes = new Map();
  for (const { number, day } of versions) {
    const [year, month, date] = day.split('-').map(Number), months = (year - firstYear) * 12 + month - firstMonth - (date < firstDay ? 1 : 0);
    const days = Math.round((Date.UTC(year, month - 1, date) - Date.UTC(firstYear, firstMonth - 1 + months, firstDay)) / 86400000);
    const earlier = Math.max(0, ...versions.filter(v => v.day < day).map(v => v.number));
    codes.set(number, [mainVersion, two(Math.floor(months / 12) + 1), two(months % 12 + 1), two(days + 1), two(number - earlier)].join('.'));
  }
  return codes;
}
async function load() {
  const response = await fetch('versions.txt', { cache: 'no-cache' });
  const versions = response.ok ? read(await response.text()) : [];
  return { versions, codes: versions.length ? versionCodes(versions) : new Map() };
}
// The home page and Admin only show the number.
const label = document.querySelector('footer [data-version]');
if (label) load().then(({ versions, codes }) => { if (versions.length) label.textContent = ' · Version ' + codes.get(versions[0].number); }).catch(() => {});
return { read, codes: versionCodes, load };
})();
