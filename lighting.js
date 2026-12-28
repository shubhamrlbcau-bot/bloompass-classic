// A fixed transfer function for an entire flight. 0 / 0 is an exact bypass.
// Contrast is a fractional gain around mid-gray. Brightness is an offset
// measured in percent of the channel range. Clamp only after both steps.
(function(root) {
  'use strict';
  function curve(brightness, contrast) {
    if (brightness===0 && contrast===0) return null;
    const values=new Uint8ClampedArray(256);
    for(let i=0;i<256;i++)
      values[i] = Math.round((i-127.5)*(1+contrast/100)+127.5+brightness*2.55);
    return values;
  }
  function mapPixels(src, table, dest) {
    if(!table) return src;
    if(!dest || dest.length!==src.length || src===dest)
      throw new Error('Lighting needs a separate pixel buffer of matching size.');
    for(let i=0;i<src.length;i+=4){
      dest[i]=table[src[i]];
      dest[i+1]=table[src[i+1]];
      dest[i+2]=table[src[i+2]];
      dest[i+3]=src[i+3];
    }
    return dest;
  }
  const api = {curve,mapPixels};
  if(typeof module!=='undefined') module.exports=api;
  else root.Light=api;
})(globalThis);
