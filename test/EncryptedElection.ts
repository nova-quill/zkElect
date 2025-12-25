import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";

describe("EncryptedElection", function () {
  beforeEach(function () {
    if (!fhevm.isMock) {
      this.skip();
    }
  });

  async function deployElection() {
    const factory = await ethers.getContractFactory("EncryptedElection");
    const contract = await factory.deploy();
    const contractAddress = await contract.getAddress();
    const signers = await ethers.getSigners();
    return { contract, contractAddress, signers };
  }

  it("creates an election with valid bounds", async function () {
    const { contract } = await deployElection();
    const now = BigInt(await time.latest());
    const endTime = now + 3600n;

    const tx = await contract.createElection("Test", ["Alice", "Bob"], endTime);
    await tx.wait();

    const count = await contract.getElectionCount();
    expect(count).to.equal(1n);

    const election = await contract.getElection(0);
    expect(election[0]).to.equal("Test");
    expect(election[1]).to.deep.equal(["Alice", "Bob"]);
    expect(election[2]).to.equal(BigInt(endTime));
    expect(election[3]).to.equal(false);
  });

  it("records encrypted votes and publishes verified results", async function () {
    const { contract, contractAddress, signers } = await deployElection();
    await fhevm.initializeCLIApi();

    const now = BigInt(await time.latest());
    const endTime = now + 3600n;
    const createTx = await contract.createElection("Private Vote", ["OptA", "OptB", "OptC"], endTime);
    await createTx.wait();

    const voteInput = await fhevm.createEncryptedInput(contractAddress, signers[1].address).add32(1).encrypt();
    const voteTx = await contract.connect(signers[1]).vote(0, voteInput.handles[0], voteInput.inputProof);
    await voteTx.wait();

    await time.increaseTo(endTime + 1n);
    const finalizeTx = await contract.finalizeElection(0);
    await finalizeTx.wait();

    const encryptedCounts = await contract.getEncryptedCounts(0);
    const handles = encryptedCounts.map((handle: string) => handle);

    const publicResults = await fhevm.publicDecrypt(handles);
    const clearCounts = handles.map((handle: string) => Number(publicResults.clearValues[handle]));

    expect(clearCounts).to.deep.equal([0, 1, 0]);

    const publishTx = await contract.publishResults(0, publicResults.abiEncodedClearValues, publicResults.decryptionProof);
    await publishTx.wait();

    const storedResults = await contract.getPublicResults(0);
    expect(storedResults.map((n: bigint) => Number(n))).to.deep.equal(clearCounts);
    const election = await contract.getElection(0);
    expect(election[4]).to.equal(true);
  });

  it("prevents double voting", async function () {
    const { contract, contractAddress, signers } = await deployElection();
    await fhevm.initializeCLIApi();

    const endTime = BigInt(await time.latest()) + 100n;
    await contract.createElection("No double votes", ["A", "B"], endTime);

    const firstBallot = await fhevm.createEncryptedInput(contractAddress, signers[1].address).add32(0).encrypt();
    await contract.connect(signers[1]).vote(0, firstBallot.handles[0], firstBallot.inputProof);

    const secondBallot = await fhevm.createEncryptedInput(contractAddress, signers[1].address).add32(1).encrypt();
    await expect(contract.connect(signers[1]).vote(0, secondBallot.handles[0], secondBallot.inputProof)).to.be.revertedWith(
      "Already voted",
    );
  });
});
