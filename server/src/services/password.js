const { bad } = require('../errors');

function validatePassword(pw) {
  const p = String(pw || '');
  if (p.length < 8) throw bad('Kata laluan mestilah sekurang-kurangnya 8 aksara');
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) throw bad('Kata laluan mesti mengandungi huruf dan nombor');
  return p;
}

module.exports = { validatePassword };
