import plural from './plural';

describe('plural', () => {
  it('uses the singular only for one', () => {
    expect(plural(1, 'sample')).to.equal('1 sample');
    expect(plural(0, 'sample')).to.equal('0 samples');
    expect(plural(2, 'cloning strategy', 'cloning strategies')).to.equal('2 cloning strategies');
  });
});
