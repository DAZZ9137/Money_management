/**
 * 뱅크샐러드 내보내기 메일(ZIP 첨부)을 구글드라이브 폴더에 자동 저장 — Google Apps Script
 * 각자(DAZZ, LaLa) 자기 구글 계정의 script.google.com 에서 따로 설치한다.
 *
 * 1) https://script.google.com → 새 프로젝트 → 이 코드를 붙여 넣기
 * 2) FOLDER_ID 에 저장할 드라이브 폴더 ID를 넣기 (폴더를 열었을 때 주소창 .../folders/ 뒤의 값)
 *    편한가계부 백업 폴더와 같은 곳을 쓰면 셀프자산관리가 두 파일을 함께 찾는다.
 * 3) 위쪽 함수 선택에서 install 을 고르고 ▶ 실행 → 권한 허용(Gmail 읽기·드라이브 쓰기)
 *    이후 1시간마다 새 메일을 확인해 첨부 ZIP을 저장하고, 처리한 메일에는 라벨을 붙인다.
 * 4) 바로 확인하려면 saveBanksaladExports 를 한 번 실행한다.
 *
 * 첨부는 뱅크샐러드가 만든 암호 ZIP 그대로 저장한다(열지 않음). 비밀번호는 셀프자산관리 앱에서만 쓴다.
 */
const FOLDER_ID = '여기에_폴더_ID';
// 뱅크샐러드 내보내기 메일: 보낸 사람 export-noreply@banksalad.com, 첨부 '이름_시작일~종료일.zip'
const QUERY = 'from:export-noreply@banksalad.com has:attachment filename:zip newer_than:60d';
const LABEL = '셀프자산관리-저장됨';

function saveBanksaladExports() {
  const folder = DriveApp.getFolderById(FOLDER_ID);
  const label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  const threads = GmailApp.search(`${QUERY} -label:${LABEL}`, 0, 20);
  let saved = 0;
  for (const th of threads) {
    for (const msg of th.getMessages()) {
      for (const a of msg.getAttachments()) {
        if (!/\.zip$/i.test(a.getName())) continue;
        const stamp = Utilities.formatDate(msg.getDate(), 'Asia/Seoul', 'yyyyMMdd-HHmm');
        const name = `뱅크샐러드_${stamp}_${a.getName()}`;
        if (folder.getFilesByName(name).hasNext()) continue;
        folder.createFile(a.copyBlob()).setName(name);
        saved++;
      }
    }
    th.addLabel(label);
  }
  console.log(`저장 ${saved}개, 확인한 메일 ${threads.length}개`);
}

function install() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'saveBanksaladExports').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('saveBanksaladExports').timeBased().everyHours(1).create();
  saveBanksaladExports();
}
