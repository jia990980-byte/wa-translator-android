// 通话记录页的“导出全文”：存成一个文本文件
window.WatShare = {
  share: (text) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/plain;charset=utf-8" }));
    a.download = "通话记录.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
};
