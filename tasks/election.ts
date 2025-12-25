import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

task("task:election-address", "Prints the EncryptedElection address").setAction(async function (_: TaskArguments, hre) {
  const deployment = await hre.deployments.get("EncryptedElection");
  console.log("EncryptedElection address:", deployment.address);
});

task("task:create-election", "Create a new election")
  .addParam("name", "Election name")
  .addParam("options", "Comma separated options (2-4)")
  .addParam("endtime", "Unix timestamp when voting ends")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const deployment = await deployments.get("EncryptedElection");
    const electionContract = await ethers.getContractAt("EncryptedElection", deployment.address);
    const [signer] = await ethers.getSigners();

    const parsedOptions = (taskArguments.options as string)
      .split(",")
      .map((option: string) => option.trim())
      .filter((option: string) => option.length > 0);
    const endTime = BigInt(taskArguments.endtime);

    console.log(
      `Creating election '${taskArguments.name}' with options [${parsedOptions.join(
        ", ",
      )}] ending at ${endTime.toString()}`,
    );

    const tx = await electionContract.connect(signer).createElection(taskArguments.name, parsedOptions, endTime);
    console.log(`Waiting for tx ${tx.hash}...`);
    await tx.wait();
    console.log("Election created!");
  });

task("task:vote", "Cast an encrypted vote")
  .addParam("id", "Election id")
  .addParam("choice", "Zero-based option index to vote for")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;

    await fhevm.initializeCLIApi();
    const electionId = Number(taskArguments.id);
    const choice = Number(taskArguments.choice);

    const deployment = await deployments.get("EncryptedElection");
    const electionContract = await ethers.getContractAt("EncryptedElection", deployment.address);
    const [signer] = await ethers.getSigners();

    const encryptedInput = await fhevm
      .createEncryptedInput(deployment.address, signer.address)
      .add32(choice)
      .encrypt();

    console.log(
      `Submitting vote for election ${electionId} with encrypted choice handle ${ethers.hexlify(encryptedInput.handles[0])}`,
    );

    const tx = await electionContract
      .connect(signer)
      .vote(electionId, encryptedInput.handles[0], encryptedInput.inputProof);
    console.log(`Waiting for tx ${tx.hash}...`);
    await tx.wait();
    console.log("Vote submitted!");
  });

task("task:finalize", "Finalize an election and make tallies public")
  .addParam("id", "Election id")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const electionId = Number(taskArguments.id);
    const deployment = await deployments.get("EncryptedElection");
    const electionContract = await ethers.getContractAt("EncryptedElection", deployment.address);
    const [signer] = await ethers.getSigners();

    const tx = await electionContract.connect(signer).finalizeElection(electionId);
    console.log(`Waiting for tx ${tx.hash}...`);
    await tx.wait();
    console.log(`Election ${electionId} finalized.`);
  });

task("task:publish-results", "Fetch public decrypt results and store them on-chain")
  .addParam("id", "Election id")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;
    await fhevm.initializeCLIApi();

    const electionId = Number(taskArguments.id);
    const deployment = await deployments.get("EncryptedElection");
    const electionContract = await ethers.getContractAt("EncryptedElection", deployment.address);
    const [signer] = await ethers.getSigners();

    const encryptedCounts = await electionContract.getEncryptedCounts(electionId);
    const handles = encryptedCounts.map((ct: string) => ct);

    console.log(`Requesting public decrypt for ${handles.length} handles...`);
    const decrypted = await fhevm.publicDecrypt(handles);
    const clearValues = handles.map((handle: string) => decrypted.clearValues[handle]);
    console.log("Clear counts:", clearValues);

    const tx = await electionContract
      .connect(signer)
      .publishResults(electionId, decrypted.abiEncodedClearValues, decrypted.decryptionProof);

    console.log(`Waiting for tx ${tx.hash}...`);
    await tx.wait();
    console.log(`Results for election ${electionId} stored on-chain.`);
  });
